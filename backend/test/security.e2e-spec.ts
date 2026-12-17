import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, enroll, login, payInstallment, prisma, World } from './fixtures';

describe('RBAC, tenant isolation & immutability (integration)', () => {
  let app: INestApplication;
  let w: World;
  const http = () => request(app.getHttpServer());
  let customerA: string;
  let customerB: string;
  let adminA: string;
  let adminB: string;
  let staffA1: string;
  let enrollmentA: string;

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    customerA = await login(app, 'tenant-a', w.customerA.mobile);
    customerB = await login(app, 'tenant-b', w.customerB.mobile);
    adminA = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
    adminB = await login(app, 'tenant-b', w.users.adminB.mobile, 'STAFF');
    staffA1 = await login(app, 'tenant-a', w.users.staffA1.mobile, 'STAFF');
    const e = await enroll(app, customerA, w.schemeA);
    enrollmentA = e.enrollmentId;
    await payInstallment(app, customerA, e.firstInstallmentId);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('RBAC', () => {
    it('rejects unauthenticated access', async () => {
      const res = await http().get('/api/enrollments').expect(401);
      expect(res.body.code).toBe('UNAUTHENTICATED');
    });

    it('customers cannot call staff endpoints', async () => {
      await http().get('/api/customers').set('Authorization', `Bearer ${customerA}`).expect(403);
      await http().get('/api/admin/dashboard').set('Authorization', `Bearer ${customerA}`).expect(403);
      await http().post('/api/gold-rates').set('Authorization', `Bearer ${customerA}`).send({ rates: [{ purity: 'K22', ratePerGram: '1' }], source: 'x' }).expect(403);
    });

    it('staff cannot call customer-only endpoints', async () => {
      await http().get('/api/me/dashboard').set('Authorization', `Bearer ${adminA}`).expect(403);
    });

    it('enforces permissions per role', async () => {
      await http().post('/api/gold-rates').set('Authorization', `Bearer ${staffA1}`).send({ rates: [{ purity: 'K22', ratePerGram: '9000' }], source: 'Board' }).expect(403);
      await http().get('/api/audit-logs').set('Authorization', `Bearer ${staffA1}`).expect(403);
      await http().get('/api/audit-logs').set('Authorization', `Bearer ${adminA}`).expect(200);
    });

    it('scopes branch staff to their branch', async () => {
      const res = await http().get('/api/customers').set('Authorization', `Bearer ${staffA1}`).expect(200);
      const ids = res.body.data.items.map((c: any) => c.id);
      expect(ids).toContain(w.customerA.id);
      expect(ids).not.toContain(w.customerA2.id);
      await http().get(`/api/customers/${w.customerA2.id}`).set('Authorization', `Bearer ${staffA1}`).expect(404);
    });

    it('prevents privilege escalation when creating users', async () => {
      const res = await http().post('/api/users').set('Authorization', `Bearer ${adminA}`).send({ name: 'Sneaky', mobile: '9111111112', roles: ['TENANT_ADMIN'] }).expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      await http().post('/api/users').set('Authorization', `Bearer ${adminA}`).send({ name: 'New Staff', mobile: '9111111113', roles: ['STAFF'] }).expect(201);
    });
  });

  describe('scheme creation', () => {
    const scheme = {
      code: 'GS-NEW', name: 'Golden Eleven', description: 'Eleven monthly installments with a bonus month.', frequency: 'MONTHLY',
      installmentCount: 11, installmentAmount: '5000', minInstallmentAmount: '1000', maxInstallmentAmount: '50000', amountStep: '500',
      benefits: [{ type: 'BONUS_INSTALLMENT', title: 'One month free', value: '1' }], terms: [{ content: 'Redeem only towards jewellery.' }],
    };

    it('creates a draft that customers only see once it is published', async () => {
      await http().post('/api/schemes').set('Authorization', `Bearer ${staffA1}`).send(scheme).expect(403);
      await http().post('/api/schemes').set('Authorization', `Bearer ${adminA}`).send({ ...scheme, minInstallmentAmount: '60000' }).expect(400);
      const created = await http().post('/api/schemes').set('Authorization', `Bearer ${adminA}`).send(scheme).expect(201);
      const id = created.body.data.id;
      expect(created.body.data.status).toBe('DRAFT');
      await http().post('/api/schemes').set('Authorization', `Bearer ${adminA}`).send(scheme).expect(409);
      const visible = async () => (await http().get('/api/schemes').set('Authorization', `Bearer ${customerA}`).expect(200)).body.data.items.map((x: { id: string }) => x.id);
      expect(await visible()).not.toContain(id);
      await http().patch(`/api/schemes/${id}/status`).set('Authorization', `Bearer ${adminA}`).send({ status: 'ACTIVE' }).expect(200);
      expect(await visible()).toContain(id);
      const e = await enroll(app, customerA, id, '5000');
      expect(await prisma.installment.count({ where: { enrollmentId: e.enrollmentId } })).toBe(11);
      expect(await prisma.auditLog.count({ where: { action: 'SCHEME_CREATED', entityId: id } })).toBe(1);
      await http().get(`/api/schemes/${id}`).set('Authorization', `Bearer ${customerB}`).set('X-Store-Id', 'tenant-b').expect(404);
    });
  });

  describe('tenant isolation', () => {
    it('same mobile in two tenants resolves to two different customers', async () => {
      const a = await http().get('/api/me').set('Authorization', `Bearer ${customerA}`).expect(200);
      const b = await http().get('/api/me').set('Authorization', `Bearer ${customerB}`).expect(200);
      expect(a.body.data.id).toBe(w.customerA.id);
      expect(b.body.data.id).toBe(w.customerB.id);
    });

    it("a tenant admin cannot read another tenant's records", async () => {
      await http().get(`/api/customers/${w.customerA.id}`).set('Authorization', `Bearer ${adminB}`).expect(404);
      await http().get(`/api/enrollments/${enrollmentA}`).set('Authorization', `Bearer ${adminB}`).expect(404);
      const list = await http().get('/api/payments').set('Authorization', `Bearer ${adminB}`).expect(200);
      expect(list.body.data.items).toHaveLength(0);
      const ledger = await http().get('/api/ledger').set('Authorization', `Bearer ${adminB}`).expect(200);
      expect(ledger.body.data.items).toHaveLength(0);
    });

    it("a customer cannot read another tenant's enrollment even with a spoofed store header", async () => {
      await http().get(`/api/enrollments/${enrollmentA}`).set('Authorization', `Bearer ${customerB}`).set('X-Store-Id', 'tenant-a').expect(404);
    });

    it('the token tenant wins over the X-Store-Id header for scheme listing', async () => {
      const res = await http().get('/api/schemes').set('Authorization', `Bearer ${customerB}`).set('X-Store-Id', 'tenant-a').expect(200);
      expect(res.body.data.items.map((s: any) => s.id)).toEqual([w.schemeB]);
    });

    it("cannot enroll into another tenant's scheme", async () => {
      await http().post('/api/enrollments').set('Authorization', `Bearer ${customerA}`)
        .send({ schemeId: w.schemeB, installmentAmount: '5000', acceptTerms: true, termsVersion: 1 }).expect(404);
    });

    it('unified transactions are scoped to the tenant and customer', async () => {
      const res = await http().get('/api/transactions').set('Authorization', `Bearer ${customerB}`).expect(200);
      expect(res.body.data.meta.total).toBe(0);
    });
  });

  describe('database immutability', () => {
    it('ledger entries cannot be updated or deleted', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE ledger_entries SET amount = 1`)).rejects.toThrow(/append-only/);
      await expect(prisma.$executeRawUnsafe(`DELETE FROM ledger_entries`)).rejects.toThrow(/append-only/);
    });

    it('audit logs cannot be altered', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE audit_logs SET action = 'X'`)).rejects.toThrow(/append-only/);
    });

    it('gold rate history is never overwritten; corrections create new rows', async () => {
      const manager = await login(app, 'tenant-a', w.users.managerA.mobile, 'STAFF');
      const created = await http().post('/api/gold-rates').set('Authorization', `Bearer ${manager}`)
        .send({ rates: [{ purity: 'K22', ratePerGram: '9100.00' }, { purity: 'K24', ratePerGram: '9930.00' }], source: 'Board rate' }).expect(201);
      const k22 = created.body.data.find((r: any) => r.purity === 'K22');
      await http().patch(`/api/gold-rates/${k22.id}`).set('Authorization', `Bearer ${manager}`).send({ ratePerGram: '9110.00', source: 'Typo correction' }).expect(200);
      await http().patch(`/api/gold-rates/${k22.id}`).set('Authorization', `Bearer ${manager}`).send({ ratePerGram: '9120.00', source: 'Second correction' }).expect(409);

      const current = await http().get('/api/gold-rates/current').set('X-Store-Id', 'tenant-a').expect(200);
      expect(current.body.data.rates.find((r: any) => r.purity === 'K22').ratePerGram).toBe('9110');
      expect(await prisma.goldRate.count({ where: { tenantId: w.tenantA.id, purity: 'K22' } })).toBe(2);
      await expect(prisma.$executeRawUnsafe(`UPDATE gold_rates SET rate_per_gram = 1`)).rejects.toThrow(/append-only/);

      const other = await http().get('/api/gold-rates/current').set('X-Store-Id', 'tenant-b').expect(200);
      expect(other.body.data.rates).toHaveLength(0);
    });

    it('money columns reject negative balances at the database level', async () => {
      await expect(prisma.$executeRawUnsafe(`UPDATE enrollments SET ledger_balance = -1 WHERE id = '${enrollmentA}'`)).rejects.toThrow(/enrollments_amounts_chk/);
    });
  });
});
