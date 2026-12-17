import axios, { AxiosError, type AxiosInstance, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { APP_CONFIG } from '@/config/app.config';
import { sessionHint, useSession, type Realm } from '@/store/session.store';
import type { CustomerProfile, StaffProfile } from '@/types/api';
import { ApiError, GENERIC_ERROR } from './errors';

const AUDIENCE: Record<Realm, 'CUSTOMER' | 'STAFF'> = { customer: 'CUSTOMER', staff: 'STAFF' };
const baseHeaders = { 'X-Store-Id': APP_CONFIG.STORE_ID };

/** Bare client used for refresh so interceptors can never loop. */
const bare = axios.create({ baseURL: APP_CONFIG.API_URL, withCredentials: true, headers: baseHeaders, timeout: 20_000 });

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const e = error as AxiosError<any>;
  if (e?.response) {
    const body = e.response.data ?? {};
    // Blob responses (file downloads) carry JSON errors that we cannot parse synchronously.
    return new ApiError(body.message ?? GENERIC_ERROR, e.response.status, body.code ?? 'ERROR', body.errors ?? [], body.details);
  }
  return new ApiError(GENERIC_ERROR, 0, 'NETWORK_ERROR');
}

const inflight: Partial<Record<Realm, Promise<boolean>>> = {};

/** Rotates the refresh cookie and stores a fresh access token. Single-flight per realm. */
export function refreshSession(realm: Realm): Promise<boolean> {
  if (!inflight[realm]) {
    inflight[realm] = bare
      .post('/auth/refresh', { audience: AUDIENCE[realm] })
      .then((res) => {
        const { accessToken, profile } = res.data.data as { accessToken: string; profile: CustomerProfile | StaffProfile };
        useSession.getState().setSession(realm, accessToken, profile as never);
        return true;
      })
      .catch(() => {
        useSession.getState().clear(realm);
        return false;
      })
      .finally(() => {
        delete inflight[realm];
      });
  }
  return inflight[realm]!;
}

/** Called once on app start: restores a session from the refresh cookie if one likely exists. */
export async function bootstrapSession(realm: Realm) {
  const state = useSession.getState()[realm];
  if (state.status !== 'unknown') return;
  if (!sessionHint.has(realm)) {
    useSession.getState().clear(realm);
    return;
  }
  await refreshSession(realm);
}

export async function logout(realm: Realm) {
  try {
    await bare.post('/auth/logout', { audience: AUDIENCE[realm] });
  } finally {
    useSession.getState().clear(realm);
  }
}

function createClient(realm: Realm): AxiosInstance {
  const client = axios.create({ baseURL: APP_CONFIG.API_URL, withCredentials: true, headers: baseHeaders, timeout: 30_000 });

  client.interceptors.request.use((config) => {
    const s = useSession.getState();
    const token = s[realm].accessToken;
    if (token) config.headers.set('Authorization', `Bearer ${token}`);
    if (realm === 'staff' && s.tenantOverride) config.headers.set('X-Tenant-ID', s.tenantOverride);
    return config;
  });

  client.interceptors.response.use(
    (res) => res,
    async (error: AxiosError<any>) => {
      const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
      const status = error.response?.status;
      const code = error.response?.data?.code;
      if (status === 401 && config && !config._retried && (code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED') && sessionHint.has(realm)) {
        config._retried = true;
        if (await refreshSession(realm)) return client(config);
      }
      if (status === 401) {
        useSession.getState().clear(realm);
      }
      throw toApiError(error);
    },
  );
  return client;
}

export const customerApi = createClient('customer');
export const staffApi = createClient('staff');
export const publicApi = bare;

/** Unwraps the `{ success, data }` envelope. */
export async function request<T>(client: AxiosInstance, config: AxiosRequestConfig): Promise<T> {
  try {
    const res = await client.request(config);
    return res.data.data as T;
  } catch (e) {
    throw toApiError(e);
  }
}

/** Fetches a file (PDF/CSV) with auth and returns it with the server filename. */
export async function download(client: AxiosInstance, url: string, params?: Record<string, unknown>) {
  try {
    const res = await client.get(url, { params, responseType: 'blob' });
    return { blob: res.data as Blob, disposition: res.headers['content-disposition'] as string | undefined };
  } catch (e) {
    const err = e as AxiosError<Blob>;
    if (err.response?.data instanceof Blob) {
      try {
        const body = JSON.parse(await err.response.data.text());
        throw new ApiError(body.message ?? GENERIC_ERROR, err.response.status, body.code ?? 'ERROR');
      } catch (inner) {
        if (inner instanceof ApiError) throw inner;
      }
    }
    throw toApiError(e);
  }
}

/** Removes empty values so query strings stay clean. */
export function cleanParams<T extends Record<string, unknown>>(params: T): Partial<T> {
  return Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')) as Partial<T>;
}
