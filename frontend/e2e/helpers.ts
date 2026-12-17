import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const STORE = 'premium-jewellers';
export const OTP = '235689';
export const STAFF_PASSWORD = 'Gold@2026dev';
const headers = { 'X-Store-Id': STORE };

/** A fresh, valid Indian mobile number that the seed does not use. */
export function newMobile() {
  return `7${String(Date.now()).slice(-6)}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`;
}

type Envelope<T> = { success: boolean; data: T; message?: string };
async function api<T>(res: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  const body = (await res.json()) as Envelope<T>;
  expect(res.ok(), `${res.url()} → ${res.status()} ${JSON.stringify(body)}`).toBeTruthy();
  return body.data;
}

/** Signs a customer in through the API (cookies land in the page's context) and opens the app. */
export async function loginCustomer(page: Page, mobile = '9876543210', fullName?: string) {
  await api(await page.request.post('/api/auth/send-otp', { headers, data: { mobile } }));
  const verified = await api<{ status: string; registrationToken?: string }>(
    await page.request.post('/api/auth/verify-otp', { headers, data: { mobile, otp: OTP } }),
  );
  if (verified.status === 'REGISTRATION_REQUIRED') {
    await api(await page.request.post('/api/auth/register', { headers, data: { registrationToken: verified.registrationToken, fullName: fullName ?? 'Test Customer' } }));
  }
  await openWithSession(page, 'customer', '/');
}

/** Signs a staff member in with email/username and password through the API and opens the console. */
export async function loginStaff(page: Page, identifier = 'rajesh@premiumjewellers.example') {
  await api(await page.request.post('/api/auth/admin/login', { headers, data: { identifier, password: STAFF_PASSWORD } }));
  await openWithSession(page, 'staff', '/admin');
}

/** The SPA only tries a silent refresh when its session hint is present. */
async function openWithSession(page: Page, kind: 'customer' | 'staff', path: string) {
  await page.goto(kind === 'staff' ? '/admin/login' : '/login');
  await page.evaluate((k) => localStorage.setItem(`gs.session.${k}`, '1'), kind);
  await page.goto(path);
  await page.waitForLoadState('networkidle');
}

/**
 * Client-side navigation. A full reload costs a token refresh, and refresh is
 * rate limited per IP, so long sweeps navigate the way a user clicking around would.
 */
export async function go(page: Page, path: string) {
  await page.evaluate((p) => {
    window.history.pushState({}, '', p);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await page.waitForLoadState('networkidle');
}

/** Collects failed API calls (5xx, and 4xx other than expected auth probes) and page errors. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (!r.url().includes('/api/')) return;
    if (r.status() >= 500 || (r.status() >= 400 && !r.url().includes('/api/auth/'))) errors.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });
  return errors;
}

/** Staff API calls with a bearer token, for test setup that is not itself under test. */
export async function staffApi(request: APIRequestContext, identifier = 'rajesh@premiumjewellers.example') {
  const login = await api<{ accessToken: string }>(await request.post('/api/auth/admin/login', { headers, data: { identifier, password: STAFF_PASSWORD } }));
  const auth = { ...headers, Authorization: `Bearer ${login.accessToken}` };
  return {
    get: async <T>(url: string) => api<T>(await request.get(url, { headers: auth })),
    post: async <T>(url: string, data: unknown) => api<T>(await request.post(url, { headers: auth, data })),
    patch: async <T>(url: string, data: unknown) => api<T>(await request.patch(url, { headers: auth, data })),
  };
}
