import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { hashPassword } from '../src/common/utils/password';
import { buildWorld, createApp, login, prisma, World } from './fixtures';

describe('Admin control centre: password login, app features, roles (integration)', () => {
  let app: INestApplication;
  let w: World;
  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  let adminA: string;
  let managerA: string;
  let customerA: string; // branch A1
  let customerA2: string; // branch A2

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    await prisma.user.update({ where: { id: w.users.adminA.id }, data: { email: 'admin@tenant-a.test', username: 'admina', passwordHash: await hashPassword('Correct-horse-9') } });
    adminA = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
    managerA = await login(app, 'tenant-a', w.users.managerA.mobile, 'STAFF');
    customerA = await login(app, 'tenant-a', w.customerA.mobile);
    customerA2 = await login(app, 'tenant-a', w.customerA2.mobile);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('password sign-in', () => {
    const attempt = (identifier: string, password: string, store = 'tenant-a') => http().post('/api/auth/admin/login').set('X-Store-Id', store).send({ identifier, password });

    it('signs in with email or username and never returns password material', async () => {
      const res = await attempt('ADMIN@tenant-a.test', 'Correct-horse-9').expect(200);
      expect(res.body.data.profile.permissions).toContain('app_features.update');
      expect(res.headers['set-cookie'][0]).not.toMatch(/Expires=/); // no "remember me" → browser-session cookie
      await attempt('admina', 'Correct-horse-9').expect(200);
      const users = await http().get('/api/users').set(auth(adminA)).expect(200);
      expect(JSON.stringify(users.body)).not.toMatch(/passwordHash|scrypt\$/);
    });

    it('does not reveal whether an account exists and does not cross tenants', async () => {
      const unknown = await attempt('nobody@tenant-a.test', 'whatever').expect(401);
      const wrong = await attempt('admin@tenant-a.test', 'wrong').expect(401);
      expect(unknown.body.message).toBe(wrong.body.message);
      await attempt('admin@tenant-a.test', 'Correct-horse-9', 'tenant-b').expect(401);
    });

    it('locks the account after 5 failed attempts, even for the right password', async () => {
      await prisma.user.update({ where: { id: w.users.adminA.id }, data: { failedLoginAttempts: 0 } });
      for (let i = 0; i < 4; i++) await attempt('admina', 'bad').expect(401);
      await attempt('admina', 'bad').expect(401);
      const locked = await attempt('admina', 'Correct-horse-9').expect(429);
      expect(locked.body.code).toBe('ACCOUNT_LOCKED');
      const audit = await prisma.auditLog.findFirst({ where: { action: 'STAFF_ACCOUNT_LOCKED', entityId: w.users.adminA.id } });
      expect(audit).not.toBeNull();
    });

    it('resets the password with a single-use emailed token and revokes sessions', async () => {
      await http().post('/api/auth/admin/forgot-password').set('X-Store-Id', 'tenant-a').send({ email: 'admin@tenant-a.test' }).expect(200);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: w.users.adminA.id } });
      expect(user.passwordResetHash).toBeTruthy();
      // The raw token only travels by email; simulate it by setting a known one.
      const token = 'x'.repeat(43);
      const { createHash } = await import('node:crypto');
      await prisma.user.update({ where: { id: user.id }, data: { passwordResetHash: createHash('sha256').update(token).digest('hex') } });
      await http().post('/api/auth/admin/reset-password').send({ token, password: 'short' }).expect(400);
      await http().post('/api/auth/admin/reset-password').send({ token, password: 'New-password-2026' }).expect(200);
      await http().post('/api/auth/admin/reset-password').send({ token, password: 'New-password-2027' }).expect(400);
      await attempt('admina', 'New-password-2026').expect(200);
      adminA = (await attempt('admina', 'New-password-2026')).body.data.accessToken;
    });
  });

  describe('customer app features', () => {
    it('exposes a feature map and navigation built from the database', async () => {
      const res = await http().get('/api/app-config').set(auth(customerA)).expect(200);
      expect(res.body.data.features).toMatchObject({ home: true, shop: true, schemes: true, profile: true });
      expect(res.body.data.navigation.filter((n: { placement: string }) => n.placement === 'BOTTOM').length).toBeLessThanOrEqual(5);
    });

    it('disabling a feature removes it from config AND blocks its API for customers (not staff)', async () => {
      await http().patch('/api/admin/app-config/features/TRANSACTIONS').set(auth(adminA)).send({ visibility: 'DISABLED' }).expect(200);
      const map = await http().get('/api/app-config/features').set(auth(customerA)).expect(200);
      expect(map.body.data.transactions).toBe(false);
      const nav = await http().get('/api/app-config/navigation').set(auth(customerA)).expect(200);
      expect(nav.body.data.map((n: { key: string }) => n.key)).not.toContain('TRANSACTIONS');
      const blocked = await http().get('/api/transactions').set(auth(customerA)).expect(403);
      expect(blocked.body.code).toBe('FEATURE_DISABLED');
      await http().get('/api/transactions').set(auth(adminA)).expect(200);
      await http().patch('/api/admin/app-config/features/TRANSACTIONS').set(auth(adminA)).send({ visibility: 'VISIBLE' }).expect(200);
      await http().get('/api/transactions').set(auth(customerA)).expect(200);
    });

    it('HIDDEN keeps the feature reachable but out of navigation', async () => {
      await http().patch('/api/admin/app-config/features/GOLD_RATES').set(auth(adminA)).send({ visibility: 'HIDDEN' }).expect(200);
      const cfg = await http().get('/api/app-config').set(auth(customerA)).expect(200);
      expect(cfg.body.data.features.goldRates).toBe(true);
      expect(cfg.body.data.navigation.map((n: { key: string }) => n.key)).not.toContain('GOLD_RATES');
      await http().get('/api/gold-rates/current').set(auth(customerA)).expect(200);
    });

    it('supports branch-level overrides', async () => {
      await http().put(`/api/admin/app-config/features/SHOP/branches/${w.branchA2}`).set(auth(adminA)).send({ visibility: 'DISABLED' }).expect(200);
      await http().get('/api/shop/products').set(auth(customerA)).expect(200);
      const res = await http().get('/api/shop/products').set(auth(customerA2)).expect(403);
      expect(res.body.code).toBe('FEATURE_DISABLED');
      await http().put(`/api/admin/app-config/features/SHOP/branches/${w.branchA2}`).set(auth(adminA)).send({ visibility: null }).expect(200);
      await http().get('/api/shop/products').set(auth(customerA2)).expect(200);
    });

    it('protects core features, requires app_features.update, and audits changes', async () => {
      await http().patch('/api/admin/app-config/features/PROFILE').set(auth(adminA)).send({ visibility: 'DISABLED' }).expect(422);
      await http().patch('/api/admin/app-config/features/SHOP').set(auth(managerA)).send({ visibility: 'DISABLED' }).expect(403);
      const log = await prisma.auditLog.findFirst({ where: { action: 'APP_FEATURE_DISABLED', entityId: 'TRANSACTIONS' } });
      expect(log?.oldValue).toMatchObject({ visibility: 'VISIBLE' });
      expect(log?.newValue).toMatchObject({ visibility: 'DISABLED' });
    });

    it('reorders homepage sections and hides those of disabled features', async () => {
      await http().patch('/api/admin/app-config/homepage').set(auth(adminA)).send({ sections: [{ key: 'GOLD_RATE', sortOrder: 0 }, { key: 'HERO_BANNER', sortOrder: 1 }, { key: 'OFFERS', enabled: false }] }).expect(200);
      const home = await http().get('/api/app-config/homepage').set(auth(customerA)).expect(200);
      const keys = home.body.data.map((s: { key: string }) => s.key);
      expect(keys[0]).toBe('GOLD_RATE');
      expect(keys).not.toContain('OFFERS');
      await http().patch('/api/admin/app-config/navigation').set(auth(adminA)).send({ items: ['HOME', 'SCHEMES', 'SAVINGS', 'SHOP', 'PROFILE', 'ORDERS'].map((featureKey) => ({ featureKey, navPlacement: 'BOTTOM' })) }).expect(422);
    });
  });

  describe('custom roles', () => {
    it('lets an admin create a role only from permissions they hold, ranked below them', async () => {
      const role = await http().post('/api/roles').set(auth(adminA)).send({ name: 'Catalogue editor', permissions: ['products.read', 'products.update'] }).expect(201);
      await http().post('/api/roles').set(auth(adminA)).send({ name: 'Too powerful', permissions: ['tenants.manage'] }).expect(403);
      await http().post('/api/roles').set(auth(adminA)).send({ name: 'Rank clash', rank: 5, permissions: [] }).expect(403);
      const user = await http().post('/api/users').set(auth(adminA)).send({ name: 'Editor', mobile: '9000000077', email: 'editor@tenant-a.test', password: 'Editor-pass-2026', roles: [role.body.data.code] }).expect(201);
      expect(user.body.data.hasPassword).toBe(true);
      const editor = (await http().post('/api/auth/admin/login').set('X-Store-Id', 'tenant-a').send({ identifier: 'editor@tenant-a.test', password: 'Editor-pass-2026' }).expect(200)).body.data.accessToken;
      await http().get('/api/admin/products').set(auth(editor)).expect(200);
      await http().get('/api/customers').set(auth(editor)).expect(403);
      // Another tenant never sees this custom role
      const adminB = await login(app, 'tenant-b', w.users.adminB.mobile, 'STAFF');
      const rolesB = await http().get('/api/roles').set(auth(adminB)).expect(200);
      expect(rolesB.body.data.map((r: { code: string }) => r.code)).not.toContain(role.body.data.code);
    });
  });

  describe('search, alerts and reports', () => {
    it('global search finds a customer by mobile within the tenant only', async () => {
      const res = await http().get('/api/admin/search').query({ q: w.customerA.mobile }).set(auth(adminA)).expect(200);
      const customers = res.body.data.groups.find((g: { type: string }) => g.type === 'customers');
      expect(customers.items.map((c: { id: string }) => c.id)).toEqual([w.customerA.id]);
    });

    it('returns alerts and a daily summary', async () => {
      await http().get('/api/admin/alerts').set(auth(adminA)).expect(200);
      const daily = await http().get('/api/admin/business-reports/daily').set(auth(adminA)).expect(200);
      expect(daily.body.data).toHaveProperty('totalCollection');
      await http().get('/api/admin/business-reports/daily').set(auth(customerA)).expect(403);
    });
  });
});
