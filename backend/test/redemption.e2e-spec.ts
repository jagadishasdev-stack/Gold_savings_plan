import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { backdate, buildWorld, createApp, enroll, login, payInstallment, prisma, World } from './fixtures';

describe('Maturity & redemption (integration)', () => {
  let app: INestApplication;
  let w: World;
  let customer: string;
  let admin: string;
  let staff: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    customer = await login(app, 'tenant-a', w.customerA.mobile);
    admin = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
    staff = await login(app, 'tenant-a', w.users.staffA1.mobile, 'STAFF');
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  async function fullyPaid(schemeId: string, amount: string) {
    const { enrollmentId } = await enroll(app, customer, schemeId, amount);
    for (let seq = 1; seq <= 3; seq++) {
      const inst = await prisma.installment.findFirstOrThrow({ where: { enrollmentId, sequence: seq } });
      await payInstallment(app, customer, inst.id);
    }
    return enrollmentId;
  }

  it('refuses redemption before maturity when the scheme does not allow it', async () => {
    const { enrollmentId, firstInstallmentId } = await enroll(app, customer, w.schemeA, '1000');
    await payInstallment(app, customer, firstInstallmentId);
    const quote = await http().get(`/api/redemptions/quote/${enrollmentId}`).set('Authorization', `Bearer ${customer}`).expect(200);
    expect(quote.body.data).toMatchObject({ canRedeem: false, isPremature: true });
    const res = await http().post('/api/redemptions').set('Authorization', `Bearer ${customer}`).send({ enrollmentId }).expect(422);
    expect(res.body.code).toBe('REDEMPTION_NOT_ALLOWED');
  });

  it('credits the benefit at maturity and redeems through the full workflow', async () => {
    const enrollmentId = await fullyPaid(w.schemeA, '2000');
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } })).status).toBe('COMPLETED');
    await backdate(enrollmentId, 4);

    const quote = await http().get(`/api/redemptions/quote/${enrollmentId}`).set('Authorization', `Bearer ${customer}`).expect(200);
    expect(quote.body.data).toMatchObject({ canRedeem: true, isMatured: true, totalContribution: '6000', benefitAmount: '2000', eligibleAmount: '8000' });
    expect(quote.body.data.conditions).toContain('Important condition');

    const created = await http().post('/api/redemptions').set('Authorization', `Bearer ${customer}`).send({ enrollmentId, notes: 'Bangles please' }).expect(201);
    const id = created.body.data.id;
    await http().post('/api/redemptions').set('Authorization', `Bearer ${customer}`).send({ enrollmentId }).expect(422);

    await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${customer}`).send({ action: 'APPROVE' }).expect(403);
    await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${staff}`).send({ action: 'REVIEW' }).expect(200);
    await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${staff}`).send({ action: 'APPROVE' }).expect(403);
    const approved = await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${admin}`).send({ action: 'APPROVE' }).expect(200);
    expect(approved.body.data.eligibleAmount).toBe('8000');

    await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${admin}`).send({ action: 'COMPLETE' }).expect(400);
    await http().patch(`/api/redemptions/${id}`).set('Authorization', `Bearer ${admin}`).send({ action: 'COMPLETE', invoiceReference: 'INV-1001' }).expect(200);

    const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
    expect(e.status).toBe('REDEEMED');
    expect(e.ledgerBalance.toString()).toBe('0');
    expect(e.benefitCredited.toString()).toBe('2000');
    const entries = await prisma.ledgerEntry.findMany({ where: { enrollmentId }, orderBy: { entryNumber: 'asc' } });
    expect(entries.map((x) => [x.type, x.direction, x.amount.toString(), x.balanceAfter.toString()])).toEqual([
      ['INSTALLMENT_PAYMENT', 'CREDIT', '2000', '2000'],
      ['INSTALLMENT_PAYMENT', 'CREDIT', '2000', '4000'],
      ['INSTALLMENT_PAYMENT', 'CREDIT', '2000', '6000'],
      ['BENEFIT_CREDIT', 'CREDIT', '2000', '8000'],
      ['REDEMPTION', 'DEBIT', '8000', '0'],
    ]);
    const actions = (await prisma.auditLog.findMany({ where: { entityId: id }, orderBy: { createdAt: 'asc' } })).map((a) => a.action);
    expect(actions).toEqual(['REDEMPTION_REQUESTED', 'REDEMPTION_UNDER_REVIEW', 'REDEMPTION_APPROVED', 'REDEMPTION_COMPLETED']);
  });

  it('allows premature redemption where permitted, forfeiting the benefit', async () => {
    const { enrollmentId, firstInstallmentId } = await enroll(app, customer, w.premiumSchemeA, '4000');
    await payInstallment(app, customer, firstInstallmentId);
    const quote = await http().get(`/api/redemptions/quote/${enrollmentId}`).set('Authorization', `Bearer ${customer}`).expect(200);
    expect(quote.body.data).toMatchObject({ canRedeem: true, isPremature: true, benefitAmount: '0', eligibleAmount: '4000' });

    const created = await http().post('/api/redemptions').set('Authorization', `Bearer ${customer}`).send({ enrollmentId }).expect(201);
    // Payments are paused while a redemption is open.
    const next = await prisma.installment.findFirstOrThrow({ where: { enrollmentId, sequence: 2 } });
    const blocked = await http().post('/api/payments/create').set('Authorization', `Bearer ${customer}`).set('Idempotency-Key', 'blocked-123').send({ installmentId: next.id }).expect(422);
    expect(blocked.body.code).toBe('REDEMPTION_IN_PROGRESS');

    const cancelled = await http().patch(`/api/redemptions/${created.body.data.id}`).set('Authorization', `Bearer ${customer}`).send({ action: 'CANCEL' }).expect(200);
    expect(cancelled.body.data.status).toBe('CANCELLED');
  });
});
