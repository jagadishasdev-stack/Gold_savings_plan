import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World } from './fixtures';
import { JobsService } from '../src/modules/jobs/jobs.service';

/** Report centre, gift inventory, fulfilment, family roles, scheme availability and related completion work. */
describe('Platform completion', () => {
  let app: INestApplication, w: World;
  let admin: string, owner: string, member: string;
  let planId: string, groupId: string;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  async function contribute(token: string, amount: string, key: string) {
    const p = await http().post(`/api/family/${groupId}/payments`).set(auth(token)).send({ amount, idempotencyKey: key }).expect(201);
    await http().post(`/api/family/${groupId}/payments/${p.body.data.id}/sandbox`).set(auth(token)).send({ outcome: 'success', method: 'UPI' }).expect(200);
  }

  beforeAll(async () => {
    w = await buildWorld();
    app = await createApp();
    admin = await login(app, w.tenantA.slug, w.users.adminA.mobile, 'STAFF');
    owner = await login(app, w.tenantA.slug, w.customerA.mobile);
    member = await login(app, w.tenantA.slug, w.customerA2.mobile);
    const plan = await http().post('/api/admin/family/plans').set(auth(admin)).send({
      schemeId: w.schemeA, name: 'Completion plan', enabled: true, minMembers: 2, maxMembers: 5, minimumAmount: '100', maximumAmount: '50000',
      durationMonths: 12, accountingMode: 'MONEY_SAVINGS', redemptionMode: 'OWNER_ONLY', approvalPercent: 100, giftsEnabled: true,
      milestones: ['5000'], branchIds: [], terms: 'Shared family savings terms for the completion tests.',
    }).expect(201);
    planId = plan.body.data.id;
    const g = await http().post('/api/family').set(auth(owner)).send({ planId, branchId: w.branchA1, name: 'Completion Family', familyType: 'JOINT', acceptTerms: true, planVersion: plan.body.data.updatedAt }).expect(201);
    groupId = g.body.data.id;
    const inv = await http().post(`/api/family/${groupId}/invitations`).set(auth(owner)).send({}).expect(201);
    await http().post('/api/family/invitation').set(auth(member)).send({ token: inv.body.data.token, action: 'ACCEPT' }).expect(201);
  });
  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  describe('report centre', () => {
    const NEW_TYPES = ['enrollments', 'ledger', 'monthly', 'gold-accumulation', 'family-groups', 'family-contributions', 'family-members', 'family-rewards'];

    it('runs and exports every new report type', async () => {
      await contribute(owner, '3000', 'report-owner-1');
      await contribute(member, '2500', 'report-member-1');
      for (const type of NEW_TYPES) {
        const r = await http().get(`/api/admin/reports/${type}`).set(auth(admin)).expect(200);
        expect(r.body.data.columns.length).toBeGreaterThan(3);
      }
      const members = await http().get('/api/admin/reports/family-members').set(auth(admin)).expect(200);
      expect(members.body.data.items.map((m: { contributed: string }) => m.contributed).sort()).toEqual(['2500.00', '3000.00']);
      const monthly = await http().get('/api/admin/reports/monthly').set(auth(admin)).expect(200);
      expect(monthly.body.data.items[0].familyCollection).toBe('5500.00');
      expect(monthly.body.data.items).toHaveLength(12);
      const csv = await http().get('/api/admin/reports/family-contributions/export').set(auth(admin)).expect(200);
      expect(csv.text).toContain('Completion Family');
    });

    it('extends the family report with new groups, reward cost and top families', async () => {
      const r = await http().get('/api/admin/family/reports').set(auth(admin)).expect(200);
      expect(r.body.data.newGroups).toBe(1);
      expect(r.body.data.topGroups[0]).toMatchObject({ id: groupId, contributions: 2 });
      expect(r.body.data.rewardCost).toBe('0');
    });

    it('hides family and ledger reports from staff without those permissions', async () => {
      const role = await prisma.role.create({
        data: { tenantId: w.tenantA.id, code: 'REPORTER', name: 'Reporter', rank: 35, permissions: { create: [{ permission: { connect: { code: 'reports.read' } } }] } },
      });
      await prisma.user.create({ data: { tenantId: w.tenantA.id, name: 'Reporter', mobile: '9000000077', userRoles: { create: { roleId: role.id } } } });
      const reporter = await login(app, w.tenantA.slug, '9000000077', 'STAFF');
      const types = (await http().get('/api/admin/reports').set(auth(reporter)).expect(200)).body.data as string[];
      expect(types).toContain('enrollments');
      expect(types).not.toContain('family-groups');
      expect(types).not.toContain('ledger');
      await http().get('/api/admin/reports/family-groups').set(auth(reporter)).expect(403);
      await http().get('/api/admin/reports/ledger').set(auth(reporter)).expect(403);
      await http().get('/api/admin/reports/enrollments').set(auth(reporter)).expect(200);
    });
  });

  describe('gift availability, delivery step and family manager role', () => {
    const day = 86400000;
    const rule = (giftId: string, name: string) => ({
      planId, giftId, name, trigger: 'CONTRIBUTION', minimumAmount: '100', requiredContributions: 1, requiredMembers: 1, consecutiveMonths: 1,
      startsAt: new Date(Date.now() - day).toISOString(), endsAt: new Date(Date.now() + day).toISOString(), enabled: true,
    });
    const gift = (name: string, extra: Record<string, unknown> = {}) => ({ name, description: 'Gift', type: 'PHYSICAL_GIFT', value: '250', stock: 5, allowBackorder: false, enabled: true, terms: 'Collect in store', ...extra });

    it('only awards gifts available at the family branch and inside their own dates', async () => {
      await http().post('/api/admin/family/gifts').set(auth(admin)).send(gift('Bad window', { startsAt: new Date(Date.now() + day).toISOString(), endsAt: new Date().toISOString() })).expect(400);
      const otherBranch = await http().post('/api/admin/family/gifts').set(auth(admin)).send(gift('Other branch gift', { branchId: w.branchA2 })).expect(201);
      const expired = await http().post('/api/admin/family/gifts').set(auth(admin)).send(gift('Expired gift', { startsAt: new Date(Date.now() - 3 * day).toISOString(), endsAt: new Date(Date.now() - day).toISOString() })).expect(201);
      const local = await http().post('/api/admin/family/gifts').set(auth(admin)).send(gift('Local gift', { branchId: w.branchA1 })).expect(201);
      for (const g of [otherBranch, expired, local]) await http().post('/api/admin/family/rules').set(auth(admin)).send(rule(g.body.data.id, `Rule ${g.body.data.name}`)).expect(201);
      await contribute(owner, '500', 'gift-window-1');
      const earned = await prisma.familyReward.findMany({ where: { groupId } });
      expect(earned.map((r) => (r.giftSnapshot as { name: string }).name)).toEqual(['Local gift']);
      // Clearing the branch on edit makes the gift available everywhere again.
      const cleared = await http().patch(`/api/admin/family/gifts/${otherBranch.body.data.id}`).set(auth(admin)).send(gift('Other branch gift')).expect(200);
      expect(cleared.body.data.branchId).toBeNull();
    });

    it('requires a delivered or collected step with proof before fulfilment', async () => {
      const reward = await prisma.familyReward.findFirstOrThrow({ where: { groupId } });
      const url = `/api/admin/family/${groupId}/rewards/${reward.id}`;
      await http().post(url).set(auth(admin)).send({ status: 'APPROVED', notes: 'Approved for collection' }).expect(201);
      await http().post(url).set(auth(admin)).send({ status: 'PREPARED', notes: 'Packed at the counter' }).expect(201);
      await http().post(url).set(auth(admin)).send({ status: 'FULFILLED', notes: 'Skipping delivery', reference: 'X-1' }).expect(409);
      await http().post(url).set(auth(admin)).send({ status: 'DELIVERED', notes: 'Collected by the owner' }).expect(400);
      await http().post(url).set(auth(admin)).send({ status: 'DELIVERED', notes: 'Collected by the owner', reference: 'SLIP-42' }).expect(201);
      await http().post(url).set(auth(admin)).send({ status: 'FULFILLED', notes: 'Closed after collection', reference: 'SLIP-42' }).expect(201);
      const steps = await prisma.familyRewardFulfillment.findMany({ where: { rewardId: reward.id }, orderBy: { createdAt: 'asc' } });
      expect(steps.map((x) => x.status)).toEqual(['APPROVED', 'PREPARED', 'DELIVERED', 'FULFILLED']);
    });

    it('lets the owner appoint a manager who can invite but not manage the family', async () => {
      const m = await prisma.familyMember.findUniqueOrThrow({ where: { groupId_customerId: { groupId, customerId: w.customerA2.id } } });
      await http().post(`/api/family/${groupId}/invitations`).set(auth(member)).send({}).expect(403);
      await http().post(`/api/family/${groupId}/members/${m.id}/role`).set(auth(member)).send({ role: 'MANAGER' }).expect(403);
      await http().post(`/api/family/${groupId}/members/${m.id}/role`).set(auth(owner)).send({ role: 'OWNER' }).expect(400);
      await http().post(`/api/family/${groupId}/members/${m.id}/role`).set(auth(owner)).send({ role: 'MANAGER' }).expect(200);
      await http().post(`/api/family/${groupId}/invitations`).set(auth(member)).send({}).expect(201);
      expect((await http().get(`/api/family/${groupId}/invitations`).set(auth(member)).expect(200)).body.data.length).toBeGreaterThan(0);
      await http().patch(`/api/family/${groupId}`).set(auth(member)).send({ name: 'Renamed by manager' }).expect(403);
      const ownerRow = await prisma.familyMember.findUniqueOrThrow({ where: { groupId_customerId: { groupId, customerId: w.customerA.id } } });
      await http().post(`/api/family/${groupId}/members/${ownerRow.id}/remove`).set(auth(member)).expect(403);
      await http().post(`/api/family/${groupId}/members/${ownerRow.id}/role`).set(auth(owner)).send({ role: 'MEMBER' }).expect(403);
      await http().post(`/api/family/${groupId}/members/${m.id}/role`).set(auth(owner)).send({ role: 'MEMBER' }).expect(200);
      await http().post(`/api/family/${groupId}/invitations`).set(auth(member)).send({}).expect(403);
    });
  });

  describe('scheme branch availability, customer visibility and gift benefits', () => {
    const enroll = (token: string, schemeId: string, extra: Record<string, unknown> = {}) =>
      http().post('/api/enrollments').set(auth(token)).send({ schemeId, installmentAmount: '5000', acceptTerms: true, termsVersion: 1, ...extra });

    it('hides counter-only schemes from customers but lets staff enroll', async () => {
      await http().patch(`/api/schemes/${w.schemeA}`).set(auth(admin)).send({ visibleToCustomers: false }).expect(200);
      expect((await http().get('/api/schemes').set(auth(owner)).expect(200)).body.data.items.map((x: { id: string }) => x.id)).not.toContain(w.schemeA);
      await http().get(`/api/schemes/${w.schemeA}`).set(auth(owner)).expect(404);
      await enroll(owner, w.schemeA).expect(404);
      await enroll(admin, w.schemeA, { customerId: w.customerA.id }).expect(201);
      await http().patch(`/api/schemes/${w.schemeA}`).set(auth(admin)).send({ visibleToCustomers: true }).expect(200);
    });

    it('offers branch-limited schemes only at those branches', async () => {
      await http().patch(`/api/schemes/${w.premiumSchemeA}`).set(auth(admin)).send({ branchIds: ['00000000-0000-4000-8000-000000000000'] }).expect(404);
      await http().patch(`/api/schemes/${w.premiumSchemeA}`).set(auth(admin)).send({ branchIds: [w.branchA2] }).expect(200);
      // customerA belongs to branch A1, customerA2 to branch A2.
      expect((await http().get('/api/schemes').set(auth(owner)).expect(200)).body.data.items.map((x: { id: string }) => x.id)).not.toContain(w.premiumSchemeA);
      expect((await http().get('/api/schemes').set(auth(member)).expect(200)).body.data.items.map((x: { id: string }) => x.id)).toContain(w.premiumSchemeA);
      await enroll(admin, w.premiumSchemeA, { customerId: w.customerA.id }).expect(422);
      await enroll(member, w.premiumSchemeA).expect(201);
    });

    it('shows gift benefits without crediting them as money', async () => {
      const before = (await http().get(`/api/schemes/${w.premiumSchemeA}`).set(auth(admin)).expect(200)).body.data;
      const benefits = [...before.benefits.map((b: { type: string; title: string; value: string }) => ({ type: b.type, title: b.title, value: b.value })), { type: 'GIFT', title: 'Silver coin on maturity', description: 'Collected at the showroom', value: '1500' }];
      const after = (await http().patch(`/api/schemes/${w.premiumSchemeA}`).set(auth(admin)).send({ benefits }).expect(200)).body.data;
      expect(after.benefits.some((b: { type: string }) => b.type === 'GIFT')).toBe(true);
      const quote = (await http().get(`/api/schemes/${w.premiumSchemeA}`).set(auth(admin)).expect(200)).body.data;
      expect(quote.projectedMaturityValue).toBe(before.projectedMaturityValue);
    });
  });

  describe('gold-weight accounting for individual schemes', () => {
    let enrollmentId: string, firstPayment: string, secondPayment: string;
    const counter = (installmentId: string) => http().post('/api/payments/counter').set(auth(admin)).send({ installmentId, method: 'CASH' });

    it('snapshots accounting on enrollment and refuses payment without a published rate', async () => {
      const existing = await prisma.enrollment.findFirstOrThrow({ where: { customerId: w.customerA.id, schemeId: w.schemeA } });
      await http().patch(`/api/schemes/${w.schemeA}`).set(auth(admin)).send({ accountingMode: 'GOLD_WEIGHT_ACCUMULATION' }).expect(400);
      await http().patch(`/api/schemes/${w.schemeA}`).set(auth(admin)).send({ accountingMode: 'GOLD_WEIGHT_ACCUMULATION', goldPurity: 'K22' }).expect(200);
      expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: existing.id } })).accountingMode).toBe('MONEY_SAVINGS');
      const { termsVersion } = await prisma.scheme.findUniqueOrThrow({ where: { id: w.schemeA } });
      const e = await http().post('/api/enrollments').set(auth(member)).send({ schemeId: w.schemeA, installmentAmount: '5000', acceptTerms: true, termsVersion }).expect(201);
      enrollmentId = e.body.data.enrollment.id;
      expect(await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).toMatchObject({ accountingMode: 'GOLD_WEIGHT_ACCUMULATION', goldPurity: 'K22' });
      expect(await prisma.goldRate.count({ where: { tenantId: w.tenantA.id, purity: 'K22' } })).toBe(0);
      const first = await prisma.installment.findFirstOrThrow({ where: { enrollmentId }, orderBy: { sequence: 'asc' } });
      await counter(first.id).expect(409);
    });

    it('credits gold at the rate quoted for each payment and never revalues history', async () => {
      await prisma.goldRate.create({ data: { tenantId: w.tenantA.id, purity: 'K22', ratePerGram: '7500', effectiveFrom: new Date(Date.now() - 60000), source: 'Board rate', createdById: w.users.adminA.id } });
      const [i1, i2] = await prisma.installment.findMany({ where: { enrollmentId }, orderBy: { sequence: 'asc' }, take: 2 });
      firstPayment = (await counter(i1.id).expect(201)).body.data.id;
      await prisma.goldRate.create({ data: { tenantId: w.tenantA.id, purity: 'K22', ratePerGram: '10000', effectiveFrom: new Date(Date.now() - 1000), source: 'Board rate', createdById: w.users.adminA.id } });
      secondPayment = (await counter(i2.id).expect(201)).body.data.id;

      const p1 = await prisma.payment.findUniqueOrThrow({ where: { id: firstPayment } });
      const p2 = await prisma.payment.findUniqueOrThrow({ where: { id: secondPayment } });
      expect([p1.goldRate?.toString(), p1.goldWeight?.toString()]).toEqual(['7500', '0.666666']);
      expect([p2.goldRate?.toString(), p2.goldWeight?.toString()]).toEqual(['10000', '0.5']);
      expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).goldBalance.toString()).toBe('1.166666');
      const entries = await prisma.ledgerEntry.findMany({ where: { enrollmentId }, orderBy: { entryNumber: 'asc' } });
      expect(entries.map((x) => [x.goldWeight.toString(), x.goldBalanceAfter.toString()])).toEqual([['0.666666', '0.666666'], ['0.5', '1.166666']]);
      const receipt = await http().get(`/api/payments/${firstPayment}/receipt`).set(auth(member)).expect(200);
      expect(receipt.body.data.gold).toMatchObject({ purity: 'K22', rate: '7500', weight: '0.666666' });
    });

    it('reverses gold on refund and still reconciles', async () => {
      const manager = await login(app, w.tenantA.slug, w.users.managerA.mobile, 'STAFF');
      await http().post(`/api/payments/${secondPayment}/refund`).set(auth(manager)).send({ reason: 'Customer paid twice' }).expect(200);
      expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).goldBalance.toString()).toBe('0.666666');
      const summary = await http().get('/api/admin/reconciliation').set(auth(admin)).expect(200);
      expect(summary.body.data.individual).toMatchObject({ matches: true, ledgerGold: '0.666666', enrollmentGold: '0.666666' });
      const rows = await http().get('/api/admin/reconciliation/enrollments?onlyDiscrepancies=true').set(auth(admin)).expect(200);
      expect(rows.body.data.items).toHaveLength(0);
      const gold = await http().get('/api/admin/reports/gold-accumulation').set(auth(admin)).expect(200);
      expect(gold.body.data.items.filter((r: { source: string }) => r.source === 'Individual')).toHaveLength(2);
      await http().patch(`/api/schemes/${w.schemeA}`).set(auth(admin)).send({ accountingMode: 'MONEY_SAVINGS' }).expect(200);
      expect((await prisma.scheme.findUniqueOrThrow({ where: { id: w.schemeA } })).goldPurity).toBeNull();
    });
  });

  describe('homepage testimonials and rewards sections', () => {
    it('validates testimonials and publishes them in the public config', async () => {
      await http().put('/api/settings/testimonials').set(auth(admin)).send({ items: [{ name: 'A', quote: 'too short' }] }).expect(400);
      await http().put('/api/settings/app').set(auth(admin)).send({ key: 'testimonials', value: [{ anything: true }] }).expect(400);
      await http().put('/api/settings/testimonials').set(auth(owner)).send({ items: [] }).expect(403);
      await http().put('/api/settings/testimonials').set(auth(admin)).send({ items: [{ name: 'Lakshmi R', location: 'Bengaluru', quote: 'Saving with my family made our daughter’s wedding set possible.', rating: 5 }] }).expect(200);
      const pub = await http().get('/api/public/config').set('X-Store-Id', w.tenantA.slug).expect(200);
      expect(pub.body.data.settings.testimonials).toEqual([{ name: 'Lakshmi R', location: 'Bengaluru', quote: 'Saving with my family made our daughter’s wedding set possible.', rating: 5 }]);
    });

    it('adds the sections for every store and hides rewards when the feature is off', async () => {
      const keys = async () => ((await http().get('/api/app-config').set(auth(owner)).expect(200)).body.data.homepage as { key: string }[]).map((x) => x.key);
      expect(await keys()).toEqual(expect.arrayContaining(['REWARDS', 'TESTIMONIALS']));
      await http().patch('/api/admin/app-config/features/REWARDS').set(auth(admin)).send({ visibility: 'DISABLED' }).expect(200);
      expect(await keys()).not.toContain('REWARDS');
      await http().patch('/api/admin/app-config/features/REWARDS').set(auth(admin)).send({ visibility: 'VISIBLE' }).expect(200);
    });
  });

  describe('configurable admin sidebar', () => {
    it('stores a store-wide layout that only settings managers can change and that cannot hide itself', async () => {
      expect((await http().get('/api/admin/navigation').set(auth(admin)).expect(200)).body.data).toEqual({ groupOrder: [], hiddenItems: [] });
      const staff = await login(app, w.tenantA.slug, w.users.staffA1.mobile, 'STAFF');
      await http().get('/api/admin/navigation').set(auth(staff)).expect(200);
      await http().get('/api/admin/navigation').set(auth(owner)).expect(403);
      await http().put('/api/admin/navigation').set(auth(staff)).send({ groupOrder: ['family'], hiddenItems: [] }).expect(403);
      await http().put('/api/admin/navigation').set(auth(admin)).send({ groupOrder: ['family'], hiddenItems: ['https://evil.example'] }).expect(400);
      await http().put('/api/settings/app').set(auth(admin)).send({ key: 'admin_navigation', value: {} }).expect(400);
      await http().put('/api/admin/navigation').set(auth(admin))
        .send({ groupOrder: ['family', 'overview', 'family'], hiddenItems: ['/admin/gold-rates/history', '/admin/app-control/sidebar', '/admin'] }).expect(200);
      expect((await http().get('/api/admin/navigation').set(auth(staff)).expect(200)).body.data).toEqual({ groupOrder: ['family', 'overview'], hiddenItems: ['/admin/gold-rates/history'] });
    });
  });

  describe('checkout coupons', () => {
    let productId: string;
    const coupon = (code: string, extra: Record<string, unknown> = {}) => ({ code, description: 'Festive savings', discountType: 'PERCENT', discountValue: '10', maxDiscount: '500', minOrderValue: '5000', perCustomerLimit: 1, validFrom: new Date(Date.now() - 86400000).toISOString(), active: true, ...extra });
    const addToCart = (token: string) => http().post('/api/shop/cart/items').set(auth(token)).send({ productId, quantity: 1 }).expect(200);
    const checkout = (token: string, couponCode?: string) => http().post('/api/shop/checkout').set(auth(token)).send({ fulfilment: 'PICKUP', branchId: w.branchA1, couponCode });

    beforeAll(async () => {
      const p = await http().post('/api/admin/products').set(auth(admin)).send({ name: 'Gold bangle', sku: 'BG-CPN', mrp: '10000', status: 'ACTIVE', stockQuantity: 20 }).expect(201);
      productId = p.body.data.id;
    });

    it('lets managers create unique codes and previews the discount on the cart', async () => {
      await http().post('/api/admin/coupons').set(auth(owner)).send(coupon('SAVE10')).expect(403);
      await http().post('/api/admin/coupons').set(auth(admin)).send(coupon('save10', { discountValue: '150' })).expect(400);
      await http().post('/api/admin/coupons').set(auth(admin)).send(coupon('save10')).expect(201);
      await http().post('/api/admin/coupons').set(auth(admin)).send(coupon('SAVE10')).expect(409);
      await addToCart(owner);
      const preview = await http().post('/api/shop/coupons/check').set(auth(owner)).send({ code: ' save10 ' }).expect(200);
      expect(preview.body.data).toMatchObject({ code: 'SAVE10', discount: '500.00', total: '9500.00' });
      await http().post('/api/shop/coupons/check').set(auth(owner)).send({ code: 'NOPE' }).expect(422);
      await http().post('/api/admin/coupons').set(auth(admin)).send(coupon('BIGSPEND', { minOrderValue: '50000' })).expect(201);
      await http().post('/api/shop/coupons/check').set(auth(owner)).send({ code: 'BIGSPEND' }).expect(422);
    });

    it('applies the coupon at checkout once per customer, and a cancelled order frees it', async () => {
      const order = (await checkout(owner, 'SAVE10').expect(201)).body.data;
      expect(order).toMatchObject({ couponCode: 'SAVE10', couponDiscount: '500', total: '9500' });
      await addToCart(owner);
      await checkout(owner, 'SAVE10').expect(422);
      expect(await prisma.cartItem.count({ where: { cart: { customerId: w.customerA.id } } })).toBe(1);
      await http().post(`/api/shop/orders/${order.id}/cancel`).set(auth(owner)).send({ reason: 'Changed my mind' }).expect(200);
      expect((await checkout(owner, 'SAVE10').expect(201)).body.data.couponDiscount).toBe('500');
      const list = (await http().get('/api/admin/coupons').set(auth(admin)).expect(200)).body.data as { code: string; used: number }[];
      expect(list.find((c) => c.code === 'SAVE10')?.used).toBe(1);
    });

    it('never lets concurrent checkouts exceed the usage limit', async () => {
      await http().post('/api/admin/coupons').set(auth(admin)).send(coupon('LASTONE', { usageLimit: 1 })).expect(201);
      await addToCart(owner);
      await addToCart(member);
      const results = await Promise.all([checkout(owner, 'LASTONE'), checkout(member, 'LASTONE')]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      expect(await prisma.order.count({ where: { couponCode: 'LASTONE' } })).toBe(1);
    });
  });

  describe('family terms, gold rate notices and maturity reminders', () => {
    it('publishes family scheme terms as a customer document', async () => {
      await http().post('/api/settings/documents').set(auth(admin)).send({ kind: 'FAMILY_TERMS', title: 'Family scheme terms', content: 'Contributions are shared family savings and remain attributed to each member.' }).expect(201);
      const doc = await http().get('/api/public/documents/FAMILY_TERMS').set('X-Store-Id', w.tenantA.slug).expect(200);
      expect(doc.body.data.title).toBe('Family scheme terms');
    });

    it('notifies only opted-in customers about new gold rates, once a day', async () => {
      await http().patch('/api/me/notification-preferences').set(auth(owner)).send({ goldRateUpdates: true }).expect(200);
      const publish = (rate: string) => http().post('/api/gold-rates').set(auth(admin)).send({ rates: [{ purity: 'K22', ratePerGram: rate }, { purity: 'K24', ratePerGram: '11000' }], source: 'Board rate' }).expect(201);
      await publish('9900');
      await publish('9950');
      const notes = await prisma.notification.findMany({ where: { type: 'GOLD_RATE' } });
      expect(notes.map((n) => n.customerId)).toEqual([w.customerA.id]);
      expect(notes[0].body).toContain('24K');
    });

    it('reminds individual savers once in the week before maturity', async () => {
      const e = await prisma.enrollment.findFirstOrThrow({ where: { customerId: w.customerA2.id, status: { in: ['ACTIVE', 'PENDING_PAYMENT'] } } });
      await prisma.enrollment.update({ where: { id: e.id }, data: { status: 'ACTIVE', maturityDate: new Date(Date.now() + 3 * 86400000) } });
      const jobs = app.get(JobsService);
      await jobs.maturityReminders();
      await jobs.maturityReminders();
      expect(await prisma.notification.count({ where: { customerId: w.customerA2.id, title: 'Your savings mature soon' } })).toBe(1);
    });
  });
});
