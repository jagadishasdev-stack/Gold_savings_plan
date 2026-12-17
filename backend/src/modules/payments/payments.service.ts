import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Payment, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { lockRow, PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, CustomerActor, isCustomer, scopeOf, StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { toDateOnly } from '../../common/utils/dates';
import { toPaise } from '../../common/utils/money';
import { AuditService } from '../audit-logs/audit.service';
import { PAYMENT_GATEWAY, PaymentGatewayService } from './gateways/payment-gateway';
import { SandboxGateway } from './gateways/sandbox.gateway';
import { paymentGoldQuote } from '../gold-rates/gold-quote';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentQueryDto, RecordCounterPaymentDto, SandboxSimulateDto, VerifyCheckoutDto } from './dto/payment.dto';

const PAYMENT_INCLUDE = {
  installment: { select: { id: true, sequence: true, dueDate: true, status: true } },
  enrollment: { select: { id: true, enrollmentNumber: true, installmentCount: true, scheme: { select: { id: true, name: true } } } },
  customer: { select: { id: true, fullName: true, mobile: true, customerCode: true } },
  branch: { select: { id: true, name: true, code: true } },
  orders: { orderBy: { createdAt: 'desc' }, take: 1 },
} satisfies Prisma.PaymentInclude;

type PaymentWithRelations = Prisma.PaymentGetPayload<{ include: typeof PAYMENT_INCLUDE }>;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly settlement: PaymentSettlementService,
    private readonly audit: AuditService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  view(p: PaymentWithRelations) {
    const order = p.orders[0];
    const awaiting = (p.status === 'PENDING' || p.status === 'INITIATED') && order && order.expiresAt > new Date();
    return {
      id: p.id,
      status: p.status,
      channel: p.channel,
      amount: p.amount,
      currency: p.currency,
      method: p.method,
      provider: p.provider,
      receiptNumber: p.receiptNumber,
      paidAt: p.paidAt,
      createdAt: p.createdAt,
      failureCode: p.failureCode,
      failureReason: p.failureReason,
      refundedAmount: p.refundedAmount,
      requiresAttention: p.requiresAttention,
      installment: { id: p.installment.id, sequence: p.installment.sequence, dueDate: toDateOnly(p.installment.dueDate), status: p.installment.status },
      enrollment: { id: p.enrollment.id, enrollmentNumber: p.enrollment.enrollmentNumber, installmentCount: p.enrollment.installmentCount, schemeName: p.enrollment.scheme.name, schemeId: p.enrollment.scheme.id },
      customer: p.customer,
      branch: p.branch,
      checkout: awaiting
        ? { ...this.gateway.checkoutParams({ providerOrderId: order.providerOrderId, amountPaise: toPaise(order.amount), currency: order.currency }), expiresAt: order.expiresAt }
        : null,
    };
  }

  private async load(where: Prisma.PaymentWhereInput) {
    const p = await this.prisma.payment.findFirst({ where, include: PAYMENT_INCLUDE });
    if (!p) throw AppException.notFound('Payment');
    return p;
  }

  /**
   * Creates (or resumes) an online payment for an installment and a gateway order.
   * Idempotent on the Idempotency-Key. Never changes financial state.
   */
  async createForInstallment(actor: CustomerActor, installmentId: string, idempotencyKey: string | undefined) {
    if (!idempotencyKey || !/^[\w-]{8,100}$/.test(idempotencyKey)) {
      throw new AppException('IDEMPOTENCY_KEY_REQUIRED', 'An Idempotency-Key header (8-100 characters) is required');
    }
    const replay = await this.prisma.payment.findUnique({
      where: { tenantId_idempotencyKey: { tenantId: actor.tenantId, idempotencyKey } },
      include: PAYMENT_INCLUDE,
    });
    if (replay) {
      if (replay.customerId !== actor.id || replay.installmentId !== installmentId) {
        throw AppException.conflict('IDEMPOTENCY_KEY_REUSED', 'This idempotency key was already used for a different request');
      }
      return this.view(replay);
    }

    const installment = await this.prisma.installment.findFirst({
      where: { id: installmentId, tenantId: actor.tenantId, enrollment: { customerId: actor.id } },
      include: { enrollment: { include: { scheme: { select: { name: true } } } } },
    });
    if (!installment) throw AppException.notFound('Installment');
    const enrollment = installment.enrollment;
    if(enrollment.contributionModel==='FLEXIBLE_CONTRIBUTION'&&enrollment.maturityDate<=new Date())throw AppException.conflict('SAVINGS_CLOSED','This plan has reached maturity');
    if (installment.status === 'PAID') throw AppException.unprocessable('INSTALLMENT_ALREADY_PAID', 'This installment has already been paid');
    if (installment.status === 'CANCELLED' || !['PENDING_PAYMENT', 'ACTIVE'].includes(enrollment.status)) {
      throw AppException.unprocessable('INSTALLMENT_NOT_PAYABLE', 'This installment cannot be paid');
    }
    const earliest = await this.prisma.installment.findFirst({
      where: { enrollmentId: enrollment.id, status: { in: ['PENDING', 'PROCESSING'] } },
      orderBy: { sequence: 'asc' },
      select: { id: true, sequence: true },
    });
    if (enrollment.contributionModel!=='FLEXIBLE_CONTRIBUTION' && earliest && earliest.id !== installment.id) {
      throw AppException.unprocessable('PAY_EARLIER_INSTALLMENT', `Please pay installment ${earliest.sequence} first`);
    }
    const openRedemption = await this.prisma.redemptionRequest.count({
      where: { enrollmentId: enrollment.id, status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } },
    });
    if (openRedemption) throw AppException.unprocessable('REDEMPTION_IN_PROGRESS', 'Payments are paused while a redemption request is open');

    // Resume an in-flight payment for this installment when its order is still valid.
    const inflight = await this.prisma.payment.findFirst({
      where: { installmentId, status: { in: ['INITIATED', 'PENDING'] } },
      include: PAYMENT_INCLUDE,
    });
    if (inflight) {
      const order = inflight.orders[0];
      if (inflight.customerId === actor.id && order && order.expiresAt > new Date()) return this.view(inflight);
      await this.reconcile(inflight.id);
      const still = await this.prisma.payment.findUnique({ where: { id: inflight.id } });
      if (still?.status === 'SUCCESS') throw AppException.unprocessable('INSTALLMENT_ALREADY_PAID', 'This installment has already been paid');
      if (still && (still.status === 'PENDING' || still.status === 'INITIATED')) {
        throw AppException.conflict('PAYMENT_IN_PROGRESS', 'A payment for this installment is already in progress');
      }
    }

    const goldQuote = await paymentGoldQuote(this.prisma, enrollment);
    let payment: Payment;
    try {
      payment = await this.prisma.payment.create({
        data: {
          tenantId: actor.tenantId,
          branchId: enrollment.branchId,
          customerId: actor.id,
          enrollmentId: enrollment.id,
          installmentId,
          amount: installment.amount,
          ...goldQuote,
          provider: this.gateway.provider,
          idempotencyKey,
          status: 'INITIATED',
          channel: 'ONLINE',
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw AppException.conflict('PAYMENT_IN_PROGRESS', 'A payment for this installment is already in progress');
      }
      throw e;
    }

    let order;
    try {
      order = await this.gateway.createOrder({
        amountPaise: toPaise(installment.amount),
        currency: 'INR',
        receipt: payment.id,
        notes: { paymentId: payment.id, enrollment: enrollment.enrollmentNumber, installment: String(installment.sequence) },
      });
    } catch (err) {
      this.logger.error({ err, paymentId: payment.id }, 'Gateway order creation failed');
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureCode: 'GATEWAY_UNAVAILABLE', failureReason: 'Payment gateway unavailable' } });
      throw new AppException('PAYMENT_GATEWAY_UNAVAILABLE', 'We could not reach the payment gateway. Please try again in a moment.', HttpStatus.BAD_GATEWAY);
    }
    if (order.amountPaise !== toPaise(installment.amount)) {
      await this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureCode: 'GATEWAY_AMOUNT_MISMATCH' } });
      throw new AppException('PAYMENT_GATEWAY_ERROR', 'The payment gateway returned an unexpected amount.', HttpStatus.BAD_GATEWAY);
    }

    await this.prisma.$transaction([
      this.prisma.paymentOrder.create({
        data: {
          paymentId: payment.id,
          provider: this.gateway.provider,
          providerOrderId: order.providerOrderId,
          amount: installment.amount,
          currency: order.currency,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + this.config.payments.orderTtlMinutes * 60_000),
          rawResponse: order.raw as Prisma.InputJsonValue,
        },
      }),
      this.prisma.payment.update({ where: { id: payment.id }, data: { status: 'PENDING' } }),
    ]);
    await this.audit.record(null, {
      tenantId: actor.tenantId, actor, action: 'PAYMENT_INITIATED', entityType: 'Payment', entityId: payment.id,
      newValue: { installmentId, amount: installment.amount, providerOrderId: order.providerOrderId },
    });
    return this.view(await this.load({ id: payment.id }));
  }

  async get(actor: Actor, id: string) {
    const p = await this.load({ id, ...scopeOf(actor) });
    // Opportunistic reconciliation while the customer waits on the status screen.
    const order = p.orders[0];
    if (p.status === 'PENDING' && order && Date.now() - order.createdAt.getTime() > 60_000) {
      await this.reconcile(p.id).catch((err) => this.logger.warn({ err, paymentId: p.id }, 'Reconcile on read failed'));
      return this.view(await this.load({ id }));
    }
    return this.view(p);
  }

  async list(actor: Actor, q: PaymentQueryDto) {
    const where: Prisma.PaymentWhereInput = { ...scopeOf(actor) };
    if (q.status) where.status = q.status;
    if (q.method) where.method = q.method;
    if (q.channel) where.channel = q.channel;
    if (q.enrollmentId) where.enrollmentId = q.enrollmentId;
    if (q.schemeId) where.enrollment = { schemeId: q.schemeId };
    if (q.requiresAttention) where.requiresAttention = q.requiresAttention === 'true';
    if (!isCustomer(actor)) {
      if (q.customerId) where.customerId = q.customerId;
      if (q.branchId && !actor.branchId) where.branchId = q.branchId;
    }
    if (q.from || q.to) where.createdAt = { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) };
    if (q.search) {
      const or: Prisma.PaymentWhereInput[] = [
        { receiptNumber: { contains: q.search, mode: 'insensitive' } },
        { orders: { some: { providerOrderId: { contains: q.search } } } },
      ];
      if (/^[0-9a-f-]{36}$/i.test(q.search)) or.push({ id: q.search });
      if (!isCustomer(actor)) {
        or.push({ customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } });
      }
      where.OR = or;
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({ where, include: PAYMENT_INCLUDE, orderBy: { createdAt: q.order }, ...skipTake(q) }),
      this.prisma.payment.count({ where }),
    ]);
    return paginate(rows.map((p) => this.view(p)), total, q);
  }

  /** Browser checkout callback. Signature AND a server-side fetch must agree before anything is settled. */
  async verifyCheckout(actor: CustomerActor, id: string, dto: VerifyCheckoutDto) {
    const p = await this.load({ id, customerId: actor.id, tenantId: actor.tenantId });
    const order = p.orders[0];
    if (!order || order.providerOrderId !== dto.providerOrderId) throw new AppException('PAYMENT_ORDER_MISMATCH', 'Payment does not match this order');
    if (!this.gateway.verifyCheckoutSignature({ providerOrderId: dto.providerOrderId, providerPaymentId: dto.providerPaymentId, signature: dto.signature })) {
      await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'PAYMENT_SIGNATURE_INVALID', entityType: 'Payment', entityId: id });
      throw new AppException('PAYMENT_SIGNATURE_INVALID', 'We could not verify this payment. If money was debited it will be reconciled automatically.');
    }
    const gp = await this.gateway.fetchPayment(dto.providerPaymentId);
    if (gp.providerOrderId !== order.providerOrderId) throw new AppException('PAYMENT_ORDER_MISMATCH', 'Payment does not match this order');
    if (gp.status === 'captured') await this.settlement.applyCapture(this.gateway.provider, gp, actor);
    else if (gp.status === 'failed') await this.settlement.applyFailure(this.gateway.provider, gp, actor);
    return this.view(await this.load({ id }));
  }

  /** Development only: completes the sandbox checkout by emitting a signed webhook. */
  async simulateSandbox(actor: CustomerActor, id: string, dto: SandboxSimulateDto, deliver: (body: Buffer, headers: Record<string, string>) => Promise<unknown>) {
    if (!(this.gateway instanceof SandboxGateway) || this.config.env === 'production') {
      throw new AppException('SANDBOX_DISABLED', 'Sandbox payments are disabled', HttpStatus.NOT_FOUND);
    }
    const p = await this.load({ id, customerId: actor.id, tenantId: actor.tenantId });
    const order = p.orders[0];
    if (!order || p.status !== 'PENDING') throw AppException.unprocessable('PAYMENT_NOT_PENDING', 'This payment is no longer awaiting checkout');
    const { body, headers } = this.gateway.simulate({
      providerOrderId: order.providerOrderId,
      outcome: dto.outcome,
      method: dto.method,
      amountPaise: toPaise(order.amount),
      currency: order.currency,
    });
    await deliver(body, headers);
    return this.view(await this.load({ id }));
  }

  /**
   * Asks the gateway for the truth about a pending payment and settles it, or
   * cancels it once the order has expired without a capture.
   */
  async reconcile(paymentId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { orders: { orderBy: { createdAt: 'desc' } } } });
    if (!payment || !['INITIATED', 'PENDING', 'FAILED'].includes(payment.status)) return;
    for (const order of payment.orders) {
      const gps = await this.gateway.fetchOrderPayments(order.providerOrderId);
      const captured = gps.find((g) => g.status === 'captured');
      if (captured) {
        await this.settlement.applyCapture(this.gateway.provider, captured, { type: 'system' });
        return;
      }
    }
    const latest = payment.orders[0];
    if ((payment.status === 'PENDING' || payment.status === 'INITIATED') && (!latest || latest.expiresAt < new Date())) {
      await this.prisma.runInTransaction(async (tx) => {
        await lockRow(tx, 'payments', payment.id);
        const fresh = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
        if (fresh.status !== 'PENDING' && fresh.status !== 'INITIATED') return;
        await tx.payment.update({ where: { id: payment.id }, data: { status: 'CANCELLED', failureCode: 'CHECKOUT_EXPIRED', failureReason: 'Checkout was not completed in time' } });
        if (latest) await tx.paymentOrder.update({ where: { id: latest.id }, data: { status: 'CANCELLED' } });
        await this.audit.record(tx, { tenantId: payment.tenantId, actor: { type: 'system' }, action: 'PAYMENT_EXPIRED', entityType: 'Payment', entityId: payment.id });
      });
    }
  }

  async reconcileStale() {
    const stale = await this.prisma.payment.findMany({
      where: { status: { in: ['INITIATED', 'PENDING'] }, createdAt: { lt: new Date(Date.now() - 2 * 60_000) } },
      select: { id: true },
      take: 200,
    });
    for (const { id } of stale) {
      await this.reconcile(id).catch((err) => this.logger.warn({ err, paymentId: id }, 'Reconciliation failed'));
    }
    return stale.length;
  }

  /** Staff-recorded payment received at the showroom counter. Fully audited. */
  async recordCounterPayment(actor: StaffActor, dto: RecordCounterPaymentDto, idempotencyKey: string | undefined) {
    const key = idempotencyKey ?? randomUUID();
    const replay = await this.prisma.payment.findUnique({ where: { tenantId_idempotencyKey: { tenantId: actor.tenantId, idempotencyKey: key } }, include: PAYMENT_INCLUDE });
    if (replay) return this.view(replay);

    const installment = await this.prisma.installment.findFirst({
      where: { id: dto.installmentId, tenantId: actor.tenantId, ...(actor.branchId && { enrollment: { branchId: actor.branchId } }) },
      include: { enrollment: true },
    });
    if (!installment) throw AppException.notFound('Installment');
    if (installment.status !== 'PENDING') throw AppException.unprocessable('INSTALLMENT_NOT_PAYABLE', 'This installment is not awaiting payment');
    if (!['PENDING_PAYMENT', 'ACTIVE'].includes(installment.enrollment.status)) throw AppException.unprocessable('INSTALLMENT_NOT_PAYABLE', 'This enrollment is not accepting payments');

    const paymentId = await this.prisma.runInTransaction(async (tx) => {
      await lockRow(tx, 'enrollments', installment.enrollmentId);
      const earliest = await tx.installment.findFirst({ where: { enrollmentId: installment.enrollmentId, status: { in: ['PENDING', 'PROCESSING'] } }, orderBy: { sequence: 'asc' } });
      if (earliest?.id !== installment.id) throw AppException.unprocessable('PAY_EARLIER_INSTALLMENT', `Installment ${earliest?.sequence} must be paid first`);
      const inflight = await tx.payment.count({ where: { installmentId: installment.id, status: { in: ['INITIATED', 'PENDING'] } } });
      if (inflight) throw AppException.conflict('PAYMENT_IN_PROGRESS', 'The customer has an online payment in progress for this installment');

      const payment = await tx.payment.create({
        data: {
          tenantId: actor.tenantId,
          branchId: installment.enrollment.branchId ?? actor.branchId,
          customerId: installment.enrollment.customerId,
          enrollmentId: installment.enrollmentId,
          installmentId: installment.id,
          amount: installment.amount,
          ...(await paymentGoldQuote(tx, installment.enrollment)),
          provider: 'counter',
          channel: 'COUNTER',
          method: dto.method,
          status: 'PENDING',
          idempotencyKey: key,
          notes: dto.notes,
          recordedById: actor.id,
        },
      });
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id, provider: 'counter', providerReference: dto.reference ? `${dto.reference}:${payment.id.slice(0, 8)}` : `CTR-${payment.id}`,
          type: 'CHARGE', status: 'SUCCESS', amount: installment.amount, method: dto.method, rawPayload: { recordedBy: actor.id, reference: dto.reference ?? null },
        },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'COUNTER_PAYMENT_RECORDED', entityType: 'Payment', entityId: payment.id,
        newValue: { installmentId: installment.id, amount: installment.amount, method: dto.method, reference: dto.reference },
      });
      await this.settlement.applyToInstallment(tx, payment, dto.method, actor);
      return payment.id;
    });
    return this.view(await this.load({ id: paymentId }));
  }

  async refund(actor: StaffActor, id: string, reason: string) {
    const payment = await this.load({ id, ...scopeOf(actor) });
    if (payment.status !== 'SUCCESS') throw AppException.unprocessable('PAYMENT_NOT_REFUNDABLE', 'Only successful payments can be refunded');
    const pendingRefund = await this.prisma.paymentTransaction.count({ where: { paymentId: id, type: 'REFUND', status: { in: ['PENDING', 'SUCCESS'] } } });
    if (pendingRefund) throw AppException.conflict('REFUND_IN_PROGRESS', 'A refund has already been initiated for this payment');
    const openRedemption = await this.prisma.redemptionRequest.count({ where: { enrollmentId: payment.enrollmentId, status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'COMPLETED'] } } });
    if (openRedemption) throw AppException.unprocessable('REDEMPTION_IN_PROGRESS', 'Payments cannot be refunded while a redemption is open or completed');

    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'PAYMENT_REFUND_REQUESTED', entityType: 'Payment', entityId: id, newValue: { reason } });

    if (payment.channel === 'COUNTER') {
      // Counter payments are refunded at the showroom; the reversal is recorded directly.
      await this.prisma.runInTransaction(async (tx) => {
        await lockRow(tx, 'payments', id);
        const fresh = await tx.payment.findUniqueOrThrow({ where: { id } });
        const ref = `CTR-RFND-${id.slice(0, 8)}`;
        await tx.paymentTransaction.create({ data: { paymentId: id, provider: 'counter', providerReference: ref, type: 'REFUND', status: 'SUCCESS', amount: fresh.amount, rawPayload: { recordedBy: actor.id, reason } } });
        await this.settlement.reverseSettlement(tx, fresh, ref, actor, reason);
      });
      return this.view(await this.load({ id }));
    }

    const charge = await this.prisma.paymentTransaction.findFirst({ where: { paymentId: id, type: 'CHARGE', status: 'SUCCESS' }, orderBy: { createdAt: 'desc' } });
    if (!charge) throw AppException.unprocessable('PAYMENT_NOT_REFUNDABLE', 'No captured gateway payment was found');
    const refund = await this.gateway.refund({ providerPaymentId: charge.providerReference, amountPaise: toPaise(payment.amount), notes: { paymentId: id, reason: reason.slice(0, 200) } });
    await this.settlement.applyRefund(this.gateway.provider, refund, actor, reason);
    return this.view(await this.load({ id }));
  }

  /** Receipt data for successful payments (used by the receipt screen and PDF). */
  async receipt(actor: Actor, id: string) {
    const p = await this.prisma.payment.findFirst({
      where: { id, ...scopeOf(actor), status: { in: ['SUCCESS', 'REFUNDED'] }, receiptNumber: { not: null } },
      include: {
        ...PAYMENT_INCLUDE,
        tenant: { select: { name: true, legalName: true, logoUrl: true, address: true, gstin: true, supportPhone: true, supportEmail: true, websiteUrl: true } },
        transactions: { where: { type: 'CHARGE', status: 'SUCCESS' }, orderBy: { createdAt: 'desc' }, take: 1 },
      },
    });
    if (!p) throw AppException.notFound('Receipt');
    return {
      receiptNumber: p.receiptNumber!,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      method: p.method,
      channel: p.channel,
      paidAt: p.paidAt,
      transactionId: p.transactions[0]?.providerReference ?? p.id,
      paymentId: p.id,
      installment: { sequence: p.installment.sequence, dueDate: toDateOnly(p.installment.dueDate) },
      installmentCount: p.enrollment.installmentCount,
      enrollmentNumber: p.enrollment.enrollmentNumber,
      schemeName: p.enrollment.scheme.name,
      gold: p.goldWeight && p.goldRate ? { purity: p.goldPurity, rate: p.goldRate, rateAt: p.goldRateAt, weight: p.goldWeight } : null,
      customer: { name: p.customer.fullName, mobile: p.customer.mobile, customerCode: p.customer.customerCode },
      branch: p.branch,
      store: p.tenant,
    };
  }
}
