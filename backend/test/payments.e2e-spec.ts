import { INestApplication } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { buildWorld, createApp, enroll, login, payInstallment, prisma, startPayment, World } from './fixtures';

const WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET!;

function signedCapture(orderId: string, amountPaise: number, paymentId = `pay_${Math.random().toString(36).slice(2)}`, eventId = `evt_${Math.random().toString(36).slice(2)}`) {
  const body = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { providerPaymentId: paymentId, providerOrderId: orderId, status: 'captured', amountPaise, currency: 'INR', method: 'UPI' } },
  });
  return { body, headers: { 'x-sandbox-signature': createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex'), 'x-sandbox-event-id': eventId, 'content-type': 'application/json' } };
}

describe('Enrollment & payment workflow (integration)', () => {
  let app: INestApplication;
  let w: World;
  let token: string;
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    app = await createApp();
    w = await buildWorld();
    token = await login(app, 'tenant-a', w.customerA.mobile);
  });
  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  describe('enrollment', () => {
    it('creates the installment schedule and snapshots terms', async () => {
      const { enrollmentId } = await enroll(app, token, w.schemeA, '2500');
      const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { installments: { orderBy: { sequence: 'asc' } } } });
      expect(e.status).toBe('PENDING_PAYMENT');
      expect(e.totalContribution.toString()).toBe('7500');
      expect(e.installments.map((i) => i.amount.toString())).toEqual(['2500', '2500', '2500']);
      expect(e.termsSnapshot).toEqual([{ content: 'Important condition', isImportant: true }, { content: 'Other condition', isImportant: false }]);
      expect(await prisma.auditLog.count({ where: { action: 'ENROLLMENT_CREATED', entityId: enrollmentId } })).toBe(1);
    });

    it('resumes an abandoned join instead of duplicating it', async () => {
      const a = await enroll(app, token, w.schemeA, '3000');
      const b = await enroll(app, token, w.schemeA, '3000');
      expect(b.enrollmentId).toBe(a.enrollmentId);
    });

    it('rejects amounts outside the scheme rules', async () => {
      const res = await http().post('/api/enrollments').set('Authorization', `Bearer ${token}`)
        .send({ schemeId: w.schemeA, installmentAmount: '1234', acceptTerms: true, termsVersion: 1 }).expect(400);
      expect(res.body.code).toBe('INVALID_INSTALLMENT_AMOUNT');
    });

    it('requires acceptance of the current terms version', async () => {
      await http().post('/api/enrollments').set('Authorization', `Bearer ${token}`)
        .send({ schemeId: w.schemeA, installmentAmount: '5000', acceptTerms: false, termsVersion: 1 }).expect(400);
      const res = await http().post('/api/enrollments').set('Authorization', `Bearer ${token}`)
        .send({ schemeId: w.schemeA, installmentAmount: '5000', acceptTerms: true, termsVersion: 99 }).expect(409);
      expect(res.body.code).toBe('TERMS_CHANGED');
    });
  });

  describe('payment success', () => {
    it('settles the installment, posts the ledger, updates totals and issues a receipt', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.schemeA, '5000');
      const payment = await payInstallment(app, token, firstInstallmentId);
      expect(payment.status).toBe('SUCCESS');
      expect(payment.receiptNumber).toMatch(/^RCP-\d{6}$/);

      const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(e).toMatchObject({ status: 'ACTIVE', paidInstallments: 1 });
      expect(e.totalPaid.toString()).toBe('5000');
      expect(e.ledgerBalance.toString()).toBe('5000');

      const inst = await prisma.installment.findUniqueOrThrow({ where: { id: firstInstallmentId } });
      expect(inst).toMatchObject({ status: 'PAID', paymentId: payment.id });

      const ledger = await prisma.ledgerEntry.findMany({ where: { enrollmentId } });
      expect(ledger).toHaveLength(1);
      expect(ledger[0]).toMatchObject({ type: 'INSTALLMENT_PAYMENT', direction: 'CREDIT', reference: payment.receiptNumber });
      expect(ledger[0].balanceAfter.toString()).toBe('5000');

      expect(await prisma.notification.count({ where: { customerId: w.customerA.id, type: 'PAYMENT_SUCCESS' } })).toBeGreaterThan(0);
      expect(await prisma.auditLog.count({ where: { entityId: payment.id, action: 'PAYMENT_SUCCEEDED' } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { entityId: firstInstallmentId, action: 'INSTALLMENT_MARKED_PAID' } })).toBe(1);

      const receipt = await http().get(`/api/payments/${payment.id}/receipt`).set('Authorization', `Bearer ${token}`).expect(200);
      expect(receipt.body.data).toMatchObject({ receiptNumber: payment.receiptNumber, amount: '5000', installment: { sequence: 1 } });
      const pdf = await http().get(`/api/payments/${payment.id}/receipt.pdf`).set('Authorization', `Bearer ${token}`).expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
    });

    it('requires installments to be paid in order', async () => {
      const { enrollmentId } = await enroll(app, token, w.premiumSchemeA, '5000');
      const third = await prisma.installment.findFirstOrThrow({ where: { enrollmentId, sequence: 3 } });
      const res = await http().post('/api/payments/create').set('Authorization', `Bearer ${token}`).set('Idempotency-Key', 'order-test-1').send({ installmentId: third.id }).expect(422);
      expect(res.body.code).toBe('PAY_EARLIER_INSTALLMENT');
    });
  });

  describe('payment failure', () => {
    it('marks the payment failed without touching the ledger, and allows a retry', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.schemeA, '1500');
      const failed = await payInstallment(app, token, firstInstallmentId, 'failure');
      expect(failed.status).toBe('FAILED');
      expect(await prisma.ledgerEntry.count({ where: { enrollmentId } })).toBe(0);
      expect((await prisma.installment.findUniqueOrThrow({ where: { id: firstInstallmentId } })).status).toBe('PENDING');
      expect(await prisma.notification.count({ where: { type: 'PAYMENT_FAILURE', data: { path: ['paymentId'], equals: failed.id } } })).toBe(1);

      const retry = await payInstallment(app, token, firstInstallmentId, 'success');
      expect(retry.status).toBe('SUCCESS');
    });
  });

  describe('trust boundaries', () => {
    it('never settles from an unverified browser callback', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.schemeA, '4000');
      const payment = await startPayment(app, token, firstInstallmentId);
      const res = await http().post(`/api/payments/${payment.id}/verify`).set('Authorization', `Bearer ${token}`)
        .send({ providerOrderId: payment.checkout.orderId, providerPaymentId: 'pay_fake', signature: 'a'.repeat(64) }).expect(400);
      expect(res.body.code).toBe('PAYMENT_SIGNATURE_INVALID');
      expect(await prisma.ledgerEntry.count({ where: { enrollmentId } })).toBe(0);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('PENDING');
    });

    it('rejects webhooks with a bad signature', async () => {
      const { firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '6000');
      const payment = await startPayment(app, token, firstInstallmentId);
      const { body } = signedCapture(payment.checkout.orderId, 600000);
      await http().post('/api/payments/webhook').set('content-type', 'application/json').set('x-sandbox-signature', 'ab'.repeat(32)).send(body).expect(401);
      expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).toBe('PENDING');
    });

    it('flags captures whose amount does not match the order', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '7000');
      const payment = await startPayment(app, token, firstInstallmentId);
      const { body, headers } = signedCapture(payment.checkout.orderId, 100);
      await http().post('/api/payments/webhook').set(headers).send(body).expect(200);
      const p = await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
      expect(p).toMatchObject({ requiresAttention: true, failureCode: 'AMOUNT_MISMATCH' });
      expect(await prisma.ledgerEntry.count({ where: { enrollmentId } })).toBe(0);
    });
  });

  describe('webhook idempotency', () => {
    it('applies a redelivered event exactly once', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '8000');
      const payment = await startPayment(app, token, firstInstallmentId);
      const evt = signedCapture(payment.checkout.orderId, 800000, 'pay_dup_1', 'evt_dup_1');
      await http().post('/api/payments/webhook').set(evt.headers).send(evt.body).expect(200);
      const second = await http().post('/api/payments/webhook').set(evt.headers).send(evt.body).expect(200);
      expect(second.body.status).toBe('duplicate');
      expect(await prisma.ledgerEntry.count({ where: { enrollmentId } })).toBe(1);
      expect(await prisma.paymentWebhook.count({ where: { eventId: 'evt_dup_1' } })).toBe(1);
    });

    it('is safe under concurrent delivery of the same capture with different event ids', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '9000');
      const payment = await startPayment(app, token, firstInstallmentId);
      const deliveries = Array.from({ length: 5 }, (_, i) => signedCapture(payment.checkout.orderId, 900000, 'pay_concurrent', `evt_c_${i}`));
      const results = await Promise.all(deliveries.map((d) => http().post('/api/payments/webhook').set(d.headers).send(d.body)));
      expect(results.every((r) => r.status === 200)).toBe(true);
      expect(await prisma.ledgerEntry.count({ where: { enrollmentId } })).toBe(1);
      const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(e.paidInstallments).toBe(1);
      expect(e.totalPaid.toString()).toBe('9000');
    });

    it('returns the same payment for a replayed Idempotency-Key', async () => {
      const { firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '10000');
      const a = await startPayment(app, token, firstInstallmentId, 'same-key-123');
      const b = await startPayment(app, token, firstInstallmentId, 'same-key-123');
      expect(b.id).toBe(a.id);
      expect(await prisma.payment.count({ where: { installmentId: firstInstallmentId } })).toBe(1);
    });
  });

  describe('refunds and adjustments', () => {
    it('refund reverses the settlement through the ledger', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.schemeA, '3500');
      const paid = await payInstallment(app, token, firstInstallmentId);
      const staffToken = await login(app, 'tenant-a', w.users.staffA1.mobile, 'STAFF');
      await http().post(`/api/payments/${paid.id}/refund`).set('Authorization', `Bearer ${staffToken}`).send({ reason: 'Customer paid twice' }).expect(403);

      const managerToken = await login(app, 'tenant-a', w.users.managerA.mobile, 'STAFF');
      const res = await http().post(`/api/payments/${paid.id}/refund`).set('Authorization', `Bearer ${managerToken}`).send({ reason: 'Customer paid twice' }).expect(200);
      expect(res.body.data.status).toBe('REFUNDED');
      const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(e).toMatchObject({ paidInstallments: 0, status: 'PENDING_PAYMENT' });
      expect(e.ledgerBalance.toString()).toBe('0');
      const entries = await prisma.ledgerEntry.findMany({ where: { enrollmentId }, orderBy: { createdAt: 'asc' } });
      expect(entries.map((x) => [x.type, x.direction, x.balanceAfter.toString()])).toEqual([
        ['INSTALLMENT_PAYMENT', 'CREDIT', '3500'],
        ['REFUND', 'DEBIT', '0'],
      ]);
      expect((await prisma.installment.findUniqueOrThrow({ where: { id: firstInstallmentId } })).status).toBe('PENDING');
    });

    it('adjustments need a different approver (maker-checker)', async () => {
      const { enrollmentId, firstInstallmentId } = await enroll(app, token, w.premiumSchemeA, '11000');
      await payInstallment(app, token, firstInstallmentId);
      const managerToken = await login(app, 'tenant-a', w.users.managerA.mobile, 'STAFF');
      const adminToken = await login(app, 'tenant-a', w.users.adminA.mobile, 'STAFF');
      const adj = await http().post('/api/ledger/adjustments').set('Authorization', `Bearer ${managerToken}`)
        .send({ enrollmentId, direction: 'CREDIT', amount: '250.50', reason: 'Goodwill credit for delayed receipt' }).expect(201);
      await http().patch(`/api/ledger/adjustments/${adj.body.data.id}`).set('Authorization', `Bearer ${managerToken}`).send({ action: 'APPROVE' }).expect(403);
      await http().patch(`/api/ledger/adjustments/${adj.body.data.id}`).set('Authorization', `Bearer ${adminToken}`).send({ action: 'APPROVE' }).expect(200);
      const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
      expect(e.ledgerBalance.toString()).toBe('11250.5');
      await http().patch(`/api/ledger/adjustments/${adj.body.data.id}`).set('Authorization', `Bearer ${adminToken}`).send({ action: 'APPROVE' }).expect(422);
    });
  });
});
