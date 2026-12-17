import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, prisma, World } from './fixtures';

describe('OTP authentication (integration)', () => {
  let app: INestApplication;
  let w: World;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('requires a store to be identified', async () => {
    const res = await http().post('/api/auth/send-otp').send({ mobile: '9876543210' }).expect(400);
    expect(res.body).toMatchObject({ success: false, code: 'STORE_REQUIRED' });
  });

  it('validates the mobile number', async () => {
    const res = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '12345' }).expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.errors[0].field).toBe('mobile');
  });

  it('logs in a registered customer and never stores the OTP in clear text', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' }).expect(200);
    expect(sent.body.data).toMatchObject({ isRegistered: true, expiresInSeconds: 300 });
    const otp = sent.body.data.devOtp;
    const stored = await prisma.otpChallenge.findFirstOrThrow({ where: { mobile: '9876543210', tenantId: w.tenantA.id }, orderBy: { createdAt: 'desc' } });
    expect(stored.codeHash).not.toContain(otp);

    const res = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210', otp }).expect(200);
    expect(res.body.data.status).toBe('AUTHENTICATED');
    expect(res.body.data.profile.id).toBe(w.customerA.id);
    expect(res.body.data).not.toHaveProperty('refreshToken');
    expect(res.headers['set-cookie'][0]).toMatch(/gs_rt_customer=.*HttpOnly/);
  });

  it('rejects wrong codes, counts attempts, and locks after the maximum', async () => {
    await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543211' }).expect(200);
    const first = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543211', otp: '000000' }).expect(400);
    expect(first.body).toMatchObject({ code: 'OTP_INVALID', details: { remainingAttempts: 4 } });
    for (let i = 0; i < 3; i++) await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543211', otp: '000000' });
    const locked = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543211', otp: '000000' }).expect(429);
    expect(locked.body.code).toBe('OTP_TOO_MANY_ATTEMPTS');
  });

  it('rejects expired codes', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' }).expect(200);
    await prisma.otpChallenge.updateMany({ where: { mobile: '9876543210', consumedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const res = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210', otp: sent.body.data.devOtp }).expect(400);
    expect(res.body.code).toBe('OTP_EXPIRED');
  });

  it('does not allow an OTP to be used twice', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' }).expect(200);
    const body = { mobile: '9876543210', otp: sent.body.data.devOtp };
    await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send(body).expect(200);
    const again = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send(body).expect(400);
    expect(again.body.code).toBe('OTP_NOT_REQUESTED');
  });

  it('blocks blocked customers before sending an OTP', async () => {
    const res = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543219' }).expect(403);
    expect(res.body.code).toBe('CUSTOMER_BLOCKED');
  });

  it('registers an unregistered mobile after verification', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '8123456789' }).expect(200);
    expect(sent.body.data.isRegistered).toBe(false);
    const verified = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '8123456789', otp: sent.body.data.devOtp }).expect(200);
    expect(verified.body.data.status).toBe('REGISTRATION_REQUIRED');

    const reg = await http()
      .post('/api/auth/register')
      .send({ registrationToken: verified.body.data.registrationToken, fullName: 'Nisha Kamath', email: '', pincode: '560001' })
      .expect(201);
    expect(reg.body.data.profile).toMatchObject({ fullName: 'Nisha Kamath', mobile: '8123456789', email: null });
    const customer = await prisma.customer.findUniqueOrThrow({ where: { tenantId_mobile: { tenantId: w.tenantA.id, mobile: '8123456789' } } });
    expect(customer.customerCode).toMatch(/^CUS-\d{6}$/);
    const audit = await prisma.auditLog.findFirst({ where: { action: 'CUSTOMER_REGISTERED', entityId: customer.id } });
    expect(audit).not.toBeNull();

    await http().post('/api/auth/register').send({ registrationToken: verified.body.data.registrationToken, fullName: 'Again' }).expect(409);
  });

  it('rotates refresh tokens and revokes the family when an old token is replayed', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' });
    const login = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210', otp: sent.body.data.devOtp });
    const cookie1 = login.headers['set-cookie'][0].split(';')[0];

    const r1 = await http().post('/api/auth/refresh').set('Cookie', cookie1).send({ audience: 'CUSTOMER' }).expect(200);
    const cookie2 = r1.headers['set-cookie'][0].split(';')[0];
    expect(cookie2).not.toEqual(cookie1);

    const replay = await http().post('/api/auth/refresh').set('Cookie', cookie1).send({ audience: 'CUSTOMER' }).expect(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');
    // The legitimate newer token is revoked too.
    await http().post('/api/auth/refresh').set('Cookie', cookie2).send({ audience: 'CUSTOMER' }).expect(401);
  });

  it('rotates native body tokens, isolates audiences, and revokes on logout', async () => {
    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' }).expect(200);
    const login = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').set('X-Client-Type', 'native')
      .send({ mobile: '9876543210', otp: sent.body.data.devOtp }).expect(200);
    const first = login.body.data.refreshToken;
    expect(typeof first).toBe('string');
    const rotated = await http().post('/api/auth/refresh').set('X-Client-Type', 'native').send({ audience: 'CUSTOMER', refreshToken: first }).expect(200);
    const next = rotated.body.data.refreshToken;
    expect(next).not.toBe(first);
    expect(rotated.body.data.profile.id).toBe(w.customerA.id);
    await http().post('/api/auth/logout').send({ audience: 'CUSTOMER', refreshToken: next }).expect(200);
    await http().post('/api/auth/refresh').set('X-Client-Type', 'native').send({ audience: 'CUSTOMER', refreshToken: next }).expect(401);
    const again = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9876543210' }).expect(200);
    const isolated = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').set('X-Client-Type', 'native').send({ mobile: '9876543210', otp: again.body.data.devOtp }).expect(200);
    await http().post('/api/auth/refresh').set('X-Client-Type', 'native').send({ audience: 'STAFF', refreshToken: isolated.body.data.refreshToken }).expect(401);
  });

  it('issues staff tokens with role permissions and hides unknown staff numbers', async () => {
    const unknown = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9111111111', audience: 'STAFF' }).expect(200);
    expect(unknown.body.data.devOtp).toBeUndefined();

    const sent = await http().post('/api/auth/send-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9000000004', audience: 'STAFF' }).expect(200);
    const res = await http().post('/api/auth/verify-otp').set('X-Store-Id', 'tenant-a').send({ mobile: '9000000004', otp: sent.body.data.devOtp, audience: 'STAFF' }).expect(200);
    expect(res.body.data.profile.roles).toEqual(['MANAGER']);
    expect(res.body.data.profile.permissions).toContain('payments.refund');
  });
});
