import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type Realm = 'CUSTOMER' | 'STAFF';
export type Profile = { id: string; name?: string; fullName?: string; mobile: string; email?: string; roles?: string[]; permissions?: string[]; tenantId?: string; branchId?: string; idleTimeoutMinutes?: number };
export type Session = { accessToken: string; refreshToken: string; profile: Profile; realm: Realm };
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || (Platform.OS === 'android' ? 'http://10.0.2.2:4000/api' : 'http://localhost:4000/api')).replace(/\/$/, '');
export const STORE = process.env.EXPO_PUBLIC_STORE_ID || 'premium-jewellers';
if (!__DEV__ && !API_URL.startsWith('https://')) throw new Error('A production HTTPS API URL must be configured');
let session: Session | null = null;
let tenant: string | null = null;
let refreshPromise: Promise<void> | null = null;
const listeners = new Set<() => void>();
export const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const getSession = () => session;
export const getTenant = () => tenant;
export function setTenant(id: string | null) { tenant = id; listeners.forEach(f => f()); }

export class ApiError extends Error { constructor(message: string, public code: string, public status: number) { super(message); } }
const key = 'gold-savings.session';
export async function saveSession(s: Session) {
  await SecureStore.setItemAsync(key, JSON.stringify({ refreshToken: s.refreshToken, realm: s.realm }), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  session = s; listeners.forEach(f => f());
}
export async function clearSession() { session = null; tenant = null; await SecureStore.deleteItemAsync(key); listeners.forEach(f => f()); }
async function raw<T>(path: string, method = 'GET', body?: unknown, token?: string): Promise<T> {
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const res = await fetch(API_URL + path, { method, signal: controller.signal, headers: { 'Content-Type': 'application/json', 'X-Store-Id': STORE, 'X-Client-Type': 'native', ...(token && { Authorization: `Bearer ${token}` }), ...(session?.realm === 'STAFF' && tenant && { 'X-Tenant-ID': tenant }) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
    const envelope = await res.json();
    if (!res.ok) throw new ApiError(envelope.message || 'Request failed', envelope.code || 'ERROR', res.status);
    return envelope.data as T;
  } finally { clearTimeout(timer); }
}
export async function restore() {
  const saved = await SecureStore.getItemAsync(key);
  if (!saved) return;
  const old = JSON.parse(saved) as { realm: Realm; refreshToken: string };
  try { const next = await raw<Omit<Session, 'realm'>>('/auth/refresh', 'POST', { audience: old.realm, refreshToken: old.refreshToken }); await saveSession({ ...next, realm: old.realm }); }
  catch (e) { if (e instanceof ApiError && e.status === 401) await clearSession(); throw e; }
}
async function refresh() {
  if (!session) throw new ApiError('Please sign in again', 'SESSION_EXPIRED', 401);
  const old = session;
  const next = await raw<Omit<Session, 'realm'>>('/auth/refresh', 'POST', { audience: old.realm, refreshToken: old.refreshToken });
  await saveSession({ ...next, realm: old.realm });
}
export async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  try { return await raw<T>(path, method, body, session?.accessToken); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !session || path.startsWith('/auth/')) throw e;
    if (!refreshPromise) refreshPromise = refresh().catch(async err => { if (err instanceof ApiError && err.status === 401) await clearSession(); throw err; }).finally(() => { refreshPromise = null; });
    await refreshPromise;
    return raw<T>(path, method, body, session?.accessToken);
  }
}
export async function logout() {
  const current = session;
  try { if (current) await raw('/auth/logout', 'POST', { audience: current.realm, refreshToken: current.refreshToken }); }
  finally { await clearSession(); }
}
export const imageUrl = (url?: string) => url?.startsWith('/') ? API_URL.replace(/\/api$/, '') + url : url;
