import { expect, test } from '@playwright/test';
import { go, loginCustomer, loginStaff, STAFF_PASSWORD, watchErrors } from './helpers';

const ADMIN_ROUTES = [
  'customers', 'customer-activity', 'support', 'family', 'schemes', 'schemes/new', 'enrollments', 'installments', 'redemptions', 'payments',
  'transactions', 'adjustments', 'reconciliation', 'coupons', 'products', 'products/new', 'categories', 'inventory', 'orders', 'offers',
  'banners', 'notifications', 'reports', 'reports/daily', 'reports/periodic', 'reports/exports', 'app-control/features', 'app-control/navigation',
  'app-control/homepage', 'app-control/sidebar', 'app-control/configuration', 'app-control/content', 'gold-rates', 'gold-rates/history',
  'branches', 'users', 'roles', 'audit-logs', 'settings',
];

/** Admin console acceptance: desktop browser, real API, seeded demo store. */
test.describe('admin console', () => {
  test('signs in with email and password', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByRole('button', { name: 'Sign in with email & password' }).click();
    await page.getByLabel('Email or username').fill('rajesh@premiumjewellers.example');
    await page.getByRole('textbox', { name: 'Password' }).fill(STAFF_PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/?$/);
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('rejects a wrong password without revealing the account', async ({ page }) => {
    await page.goto('/admin/login');
    await page.getByRole('button', { name: 'Sign in with email & password' }).click();
    await page.getByLabel('Email or username').fill('rajesh@premiumjewellers.example');
    await page.getByRole('textbox', { name: 'Password' }).fill('not-the-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: /incorrect|invalid/i }).first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test('every admin screen loads without errors', async ({ page }) => {
    const errors = watchErrors(page);
    await loginStaff(page);
    const sidebar = await page.getByRole('navigation', { name: 'Admin' }).getByRole('link').evaluateAll((links) => links.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
    expect(sidebar.length).toBeGreaterThan(20);
    const routes = [...new Set([...ADMIN_ROUTES.map((r) => `/admin/${r}`), ...sidebar])];
    for (const route of routes) {
      await go(page, route);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 }), route).toBeVisible();
      await expect(page.getByText('Something went wrong'), route).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });

  test('finds a customer and opens their 360° view', async ({ page }) => {
    await loginStaff(page);
    await go(page, '/admin/customers');
    await page.getByRole('searchbox', { name: /search name, mobile/i }).fill('9876543210');
    await page.getByRole('row').filter({ hasText: 'Ananya Rao' }).first().click();
    await expect(page).toHaveURL(/\/admin\/customers\/[0-9a-f-]{36}/);
    await expect(page.getByRole('heading', { level: 1, name: /Ananya Rao/ })).toBeVisible();
    await page.getByRole('tab', { name: 'Schemes' }).click();
    await expect(page.getByText('ENR-000001').first()).toBeVisible();
  });

  test('publishes a gold rate that customers see immediately', async ({ page, request }) => {
    await loginStaff(page);
    await go(page, '/admin/gold-rates');
    const current = await request.get('/api/gold-rates/current');
    const rates = (await current.json()).data as { purity: string; ratePerGram: string }[] | { rates: { purity: string; ratePerGram: string }[] };
    const list = Array.isArray(rates) ? rates : rates.rates;
    const next = Math.round(Number(list.find((r) => r.purity === 'K22')!.ratePerGram)) + 15;
    await page.getByRole('textbox', { name: '22K / gram' }).fill(String(next));
    await page.getByRole('button', { name: 'Publish rates' }).click();
    await expect(page.getByRole('region', { name: 'Price per gram' })).toContainText(`₹${next.toLocaleString('en-IN')}`);
    const after = JSON.stringify((await (await request.get('/api/gold-rates/current')).json()).data);
    expect(after).toContain(String(next));
  });

  test('disabling a customer feature hides it from the app, re-enabling restores it', async ({ page, browser }) => {
    await loginStaff(page);
    await go(page, '/admin/app-control/features');
    const offers = page.getByRole('radiogroup', { name: 'Offers visibility' });
    await offers.getByRole('radio', { name: 'Disabled' }).click();
    await expect(offers.getByRole('radio', { name: 'Disabled' })).toBeChecked();

    const customer = await browser.newPage({ baseURL: test.info().project.use.baseURL });
    await loginCustomer(customer);
    const blocked = await customer.request.get('/api/offers');
    expect(blocked.status()).toBe(403);
    expect((await blocked.json()).code).toBe('FEATURE_DISABLED');

    await offers.getByRole('radio', { name: 'Visible' }).click();
    await expect(offers.getByRole('radio', { name: 'Visible' })).toBeChecked();
    await expect.poll(async () => (await customer.request.get('/api/offers')).status()).toBe(200);
    await customer.close();
  });

  test('exports the daily business report as CSV', async ({ page }) => {
    await loginStaff(page);
    await go(page, '/admin/reports/daily');
    await expect(page.getByText('Total collection')).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
  });

  test('branch staff cannot open tenant-wide administration', async ({ page }) => {
    await loginStaff(page, 'deepak');
    const sidebar = page.getByRole('navigation', { name: 'Admin' });
    await expect(sidebar.getByRole('link', { name: 'All Customers' })).toBeVisible();
    for (const hidden of ['Roles & Permissions', 'Admin Activity', 'Customer App Features']) await expect(sidebar.getByRole('link', { name: hidden })).toHaveCount(0);
    const denied = page.waitForResponse((r) => r.url().includes('/api/roles') && r.status() === 403);
    await go(page, '/admin/roles');
    await denied;
    await expect(page.getByRole('main').getByRole('alert').first()).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
  });
});
