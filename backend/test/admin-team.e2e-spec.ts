import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World } from './fixtures';

describe('Store admin creation, OTP access and attributable activity', () => {
  let app: INestApplication;
  let w: World;
  let owner: string;
  const admins: { id: string; name: string; mobile: string; token: string }[] = [];
  const http = () => request(app.getHttpServer());
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const input = { name: 'Second Admin', mobile: '9111111100', email: 'second@store.test' };

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    owner = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
  });
  afterAll(async () => { await app.close(); await prisma.$disconnect(); });

  it('requires email and mobile and rejects client-selected roles, tenants and branches', async () => {
    for (const data of [
      { name: input.name, mobile: input.mobile }, { name: input.name, email: input.email },
      { ...input, email: 'invalid' }, { ...input, mobile: '123' },
      { ...input, roles: ['SUPER_ADMIN'] }, { ...input, tenantId: w.tenantB.id }, { ...input, branchId: w.branchA1 },
    ]) await http().post('/api/users/admins').set(auth(owner)).send(data).expect(400);
  });

  it('allows five distinct store admins to sign in by OTP and access the dashboard', async () => {
    for (let i = 0; i < 4; i++) {
      const data = { name: `Store Admin ${i + 2}`, mobile: `911111110${i}`, email: ` ADMIN${i}@STORE.TEST ` };
      const res = await http().post('/api/users/admins').set(auth(owner)).send(data).expect(201);
      expect(res.body.data).toMatchObject({ tenantId: w.tenantA.id, branchId: null, hasPassword: false, email: `admin${i}@store.test` });
      expect(res.body.data.roles.map((r: { code: string }) => r.code)).toEqual(['TENANT_ADMIN']);
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
      const token = await login(app, 'tenant-a', data.mobile, 'STAFF');
      await http().get('/api/admin/dashboard').set(auth(token)).expect(200);
      admins.push({ id: res.body.data.id, name: data.name, mobile: data.mobile, token });
    }
    expect(await prisma.user.count({ where: { tenantId: w.tenantA.id, userRoles: { some: { role: { code: 'TENANT_ADMIN' } } } } })).toBe(5);
  });

  it('rejects duplicate mobile or email within the store', async () => {
    await http().post('/api/users/admins').set(auth(owner)).send({ ...input, mobile: admins[0].mobile }).expect(409);
    await http().post('/api/users/admins').set(auth(owner)).send({ ...input, mobile: '9111111199', email: 'admin0@store.test' }).expect(409);
  });

  it('does not allow customers, staff or custom user managers to create full admins', async () => {
    const customer = await login(app, 'tenant-a', w.customerA.mobile);
    const staff = await login(app, 'tenant-a', w.users.staffA1.mobile, 'STAFF');
    for (const token of [customer, staff]) await http().post('/api/users/admins').set(auth(token)).send(input).expect(403);
    const role = await prisma.role.create({ data: { code: 'CUSTOM_USER_MANAGER', tenantId: w.tenantA.id, name: 'User manager', rank: 25, permissions: { create: { permission: { connect: { code: 'users.manage' } } } } } });
    await prisma.userRole.create({ data: { userId: w.users.managerA.id, roleId: role.id } });
    const manager = await login(app, 'tenant-a', w.users.managerA.mobile, 'STAFF');
    await http().post('/api/users/admins').set(auth(manager)).send(input).expect(403);
  });

  it('records separate identities, timestamps and before/after values for the same record', async () => {
    for (const admin of admins.slice(0, 2)) {
      const before = await prisma.branch.findUniqueOrThrow({ where: { id: w.branchA1 } });
      const started = Date.now();
      await http().patch(`/api/branches/${w.branchA1}`).set(auth(admin.token)).send({ name: `Updated by ${admin.name}` }).expect(200);
      const res = await http().get('/api/audit-logs').set(auth(owner)).query({ actorId: admin.id, actorType: 'USER', entityId: w.branchA1 }).expect(200);
      const entry = res.body.data.items[0];
      expect(entry).toMatchObject({ actorId: admin.id, actorName: admin.name, action: 'BRANCH_UPDATED', oldValue: { name: before.name }, newValue: { name: `Updated by ${admin.name}` } });
      expect(new Date(entry.createdAt).getTime()).toBeGreaterThanOrEqual(started);
      const creation = await prisma.auditLog.findFirstOrThrow({ where: { entityId: admin.id, action: 'USER_CREATED' } });
      expect(creation.actorId).toBe(w.users.adminA.id);
    }
    const actors = await http().get('/api/audit-logs/actors').set(auth(owner)).expect(200);
    expect(actors.body.data.map((a: { actorId: string }) => a.actorId)).toEqual(expect.arrayContaining(admins.map((a) => a.id)));
    await http().get('/api/audit-logs').set(auth(owner)).query({ actorId: 'invalid' }).expect(400);
  });

  it('audits support updates and isolates accounts and activity across stores', async () => {
    const support = await prisma.supportRequest.create({ data: { tenantId: w.tenantA.id, branchId: w.branchA1, customerId: w.customerA.id, category: 'GENERAL', subject: 'Help', message: 'Please help with my savings' } });
    await http().patch(`/api/support-requests/${support.id}`).set(auth(admins[0].token)).send({ status: 'RESOLVED' }).expect(200);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: support.id, action: 'SUPPORT_REQUEST_UPDATED' } });
    expect(log.actorId).toBe(admins[0].id);
    const other = await login(app, 'tenant-b', w.users.adminB.mobile, 'STAFF');
    const events = await http().get('/api/audit-logs').set(auth(other)).query({ actorId: admins[0].id }).expect(200);
    expect(events.body.data.items).toHaveLength(0);
    const actors = await http().get('/api/audit-logs/actors').set(auth(other)).expect(200);
    expect(actors.body.data.map((a: { actorId: string }) => a.actorId)).not.toContain(admins[0].id);
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-b').send({ mobile: admins[0].mobile, audience: 'STAFF' }).expect(200);
    await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-b').send({ mobile: admins[0].mobile, audience: 'STAFF', otp: sent.body.data.devOtp ?? '123456' }).expect(400);
  });
});
