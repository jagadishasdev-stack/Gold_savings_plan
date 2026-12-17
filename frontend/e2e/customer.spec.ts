import { expect, test } from '@playwright/test';
import { go, loginCustomer, newMobile, OTP, staffApi, watchErrors } from './helpers';

/** Customer acceptance: real browser, real API, seeded demo store. Runs at phone size. */
test.describe('customer app', () => {
  test('signs in with a mobile OTP', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Mobile number').fill('9876543210');
    await page.getByRole('button', { name: /continue/i }).click();
    await expect(page.getByRole('heading', { name: 'Enter OTP' })).toBeVisible();
    await page.getByLabel('Digit 1').pressSequentially(OTP);
    await expect(page.getByRole('heading', { level: 1, name: /Ananya/ })).toBeVisible();
    await expect(page.getByText('Gold Savings 11 Months').first()).toBeVisible();
  });

  test('registers a new mobile number through Join Us', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Mobile number').fill(newMobile());
    await page.getByRole('button', { name: /continue/i }).click();
    await page.getByLabel('Digit 1').pressSequentially(OTP);
    await expect(page.getByRole('heading', { name: 'Join Us' })).toBeVisible();
    await page.getByLabel('Full name').fill('Meera Iyer');
    await page.getByRole('button', { name: /create account/i }).click();
    await expect(page.getByRole('heading', { level: 1, name: /Meera/ })).toBeVisible();
  });

  test('enrolls in a scheme, pays the first installment and sees it in the ledger', async ({ page }) => {
    const errors = watchErrors(page);
    await loginCustomer(page, newMobile(), 'Kavya Nair');
    await go(page, '/schemes');
    await page.getByRole('link', { name: /Gold Savings 12 Months/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Gold Savings 12 Months' })).toBeVisible();
    await page.getByRole('link', { name: /join|enrol|start/i }).first().click();

    await expect(page.getByRole('heading', { name: 'Select your plan' })).toBeVisible();
    await page.getByRole('button', { name: /continue/i }).click();
    await expect(page.getByRole('heading', { name: 'Confirm your details' })).toBeVisible();
    await page.getByRole('button', { name: /confirm details/i }).click();
    await expect(page.getByRole('heading', { name: 'Review your scheme' })).toBeVisible();
    await page.getByRole('button', { name: /continue/i }).click();
    await expect(page.getByRole('heading', { name: 'Terms & Conditions' })).toBeVisible();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: /agree & continue to payment/i }).click();

    await expect(page.getByRole('heading', { name: 'Pay your first installment' })).toBeVisible();
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Pay now' }).click();
    await expect(page.getByRole('heading', { name: /Welcome to Gold Savings 12 Months/ })).toBeVisible({ timeout: 20_000 });

    await go(page, '/ledger');
    await expect(page.getByText(/₹3,000/).first()).toBeVisible();
    await go(page, '/transactions');
    await expect(page.getByText(/₹3,000/).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('pays the next installment from the home screen', async ({ page }) => {
    await loginCustomer(page);
    await page.getByRole('main').getByRole('link', { name: 'Pay installment', exact: true }).click();
    await page.getByRole('button', { name: /^Pay ₹/ }).click();
    await page.getByRole('button', { name: 'Pay now' }).click();
    await expect(page.getByText('Payment successful')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('link', { name: 'View receipt' }).click();
    await expect(page.getByText(/receipt/i).first()).toBeVisible();
  });

  test('requests redemption of a matured plan', async ({ page }) => {
    await loginCustomer(page);
    await go(page, '/savings');
    await page.getByRole('link', { name: /Gold Savings 12 Months.*Matured/ }).click();
    await page.getByRole('button', { name: /check eligibility & redeem/i }).click();
    await expect(page.getByText('Eligible amount')).toBeVisible();
    await page.getByRole('button', { name: /submit redemption request/i }).click();
    await expect(page.getByText('Request submitted')).toBeVisible();
  });

  test('reserves jewellery: product → cart → checkout → order', async ({ page }) => {
    const errors = watchErrors(page);
    await loginCustomer(page);
    await go(page, '/shop');
    await page.locator('article').first().getByRole('link').last().click();
    await expect(page.getByText('You pay')).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/shop/cart/items') && r.ok()),
      page.getByRole('button', { name: /add to cart/i }).click(),
    ]);
    await go(page, '/cart');
    await page.getByRole('link', { name: 'Checkout' }).click();
    await page.getByRole('button', { name: 'Place order' }).click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}/, { timeout: 20_000 });
    await expect(page.getByText(/ORD-|order/i).first()).toBeVisible();
    await go(page, '/orders');
    await expect(page.getByRole('link').filter({ hasText: /ORD/ }).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('family gold: create a group, invite by mobile, accept in-app and contribute', async ({ page, browser, request }) => {
    const admin = await staffApi(request);
    const schemes = await admin.get<{ items: { id: string; name: string }[] }>('/api/schemes?limit=50');
    const planName = `Family Gold ${Date.now()}`;
    await admin.post('/api/admin/family/plans', {
      schemeId: schemes.items[0].id, name: planName, enabled: true, minMembers: 2, maxMembers: 4, minimumAmount: '500', maximumAmount: '50000',
      durationMonths: 12, accountingMode: 'MONEY_SAVINGS', redemptionMode: 'OWNER_ONLY', approvalPercent: 100, giftsEnabled: false,
      milestones: ['10000'], branchIds: [], terms: 'Contributions are shared family savings, redeemable at maturity.',
    });
    const errors = watchErrors(page);
    const inviteeMobile = newMobile();

    await loginCustomer(page, newMobile(), 'Lakshmi Menon');
    await go(page, '/family/new');
    await page.getByRole('radio', { name: /Immediate family/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByPlaceholder('Your family name').fill('Menon Family Gold');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('radio', { name: new RegExp(planName) }).check();
    await page.getByRole('combobox').selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Review your plan' })).toBeVisible();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Create family' }).click();

    await expect(page.getByText('Family group created')).toBeVisible();
    const familyUrl = page.url();
    await page.getByRole('button', { name: /invite members/i }).click();
    await page.getByLabel('Invitee mobile number').fill(inviteeMobile);
    await page.getByRole('button', { name: 'Create invitation' }).click();
    await expect(page.getByLabel('Secure invitation link')).toBeVisible();

    const invitee = await browser.newPage({ baseURL: test.info().project.use.baseURL, viewport: page.viewportSize() ?? undefined });
    await loginCustomer(invitee, inviteeMobile, 'Arjun Menon');
    await go(invitee, '/family');
    const invitation = invitee.getByRole('region', { name: 'Family invitations' });
    await expect(invitation).toContainText('Menon Family Gold');
    await invitation.getByRole('button', { name: 'Accept' }).click();
    await expect(invitee).toHaveURL(familyUrl);

    await invitee.getByRole('button', { name: 'Contribute now' }).click();
    await invitee.getByPlaceholder(/₹/).fill('2500');
    await invitee.getByRole('button', { name: /^Pay ₹/ }).click();
    await invitee.getByRole('button', { name: 'Simulate success' }).click();
    await expect(invitee.getByRole('button', { name: 'Make another contribution' })).toBeVisible({ timeout: 20_000 });
    await expect(invitee.getByText('₹2,500').first()).toBeVisible();

    await page.reload();
    await expect(page.getByText('Total family savings')).toBeVisible();
    await expect(page.getByText('₹2,500').first()).toBeVisible();
    await expect(page.getByText('2 of 4')).toBeVisible();
    expect(errors).toEqual([]);
    await invitee.close();
  });

  test('every customer screen loads without errors', async ({ page }) => {
    const errors = watchErrors(page);
    await loginCustomer(page);
    for (const path of ['/', '/schemes', '/savings', '/ledger', '/transactions', '/gold-rates', '/notifications', '/offers', '/shop', '/cart', '/wishlist', '/orders', '/family', '/family/rewards', '/profile', '/profile/edit', '/profile/notifications', '/profile/contact', '/profile/policies/terms']) {
      await go(page, path);
      await expect(page.locator('main h1').first(), path).toBeVisible();
      await expect(page.getByText('Something went wrong'), path).toHaveCount(0);
    }
    expect(errors).toEqual([]);
  });
});
