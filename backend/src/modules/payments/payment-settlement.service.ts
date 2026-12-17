import { businessToday } from '../../common/utils/dates';
import { Injectable, Logger } from '@nestjs/common';
import { Payment, PaymentMethod, Prisma } from '@prisma/client';
import { lockRow, PrismaService, Tx } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { formatINR, toPaise } from '../../common/utils/money';
import { AuditActor, AuditService } from '../audit-logs/audit.service';
import { NotificationService } from '../notifications/notification.service';
import { LedgerService } from '../ledger/ledger.service';
import { goldWeight } from '../gold-rates/gold-quote';
import { GatewayPayment, GatewayRefund } from './gateways/payment-gateway';

export type SettlementOutcome = 'applied' | 'duplicate' | 'mismatch' | 'needs_attention' | 'failed' | 'ignored';

/**
 * Applies VERIFIED gateway results to financial records. Every entry point here
 * must only be called with data that came from a signature-verified webhook or a
 * server-to-server gateway fetch — never from unverified client input.
 *
 * All mutations for one event happen in a single transaction:
 *   lock payment → idempotency check → payment transaction → payment status →
 *   lock enrollment → installment PAID → ledger CREDIT → enrollment totals →
 *   receipt number → notification → audit
 */
@Injectable()
export class PaymentSettlementService {
  private readonly logger = new Logger(PaymentSettlementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  private async findPaymentByOrder(tx: Tx, provider: string, providerOrderId: string) {
    const order = await tx.paymentOrder.findUnique({ where: { provider_providerOrderId: { provider, providerOrderId } } });
    if (!order) return null;
    await lockRow(tx, 'payments', order.paymentId);
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: order.paymentId } });
    return { order, payment };
  }

  /** Handles a captured gateway payment. Safe to call any number of times for the same event. */
  async applyCapture(provider: string, gp: GatewayPayment, actor: AuditActor): Promise<SettlementOutcome> {
    if (gp.status !== 'captured') return 'ignored';
    return this.prisma.runInTransaction(async (tx) => {
      const found = await this.findPaymentByOrder(tx, provider, gp.providerOrderId);
      if (!found) {
        this.logger.warn({ provider, providerOrderId: gp.providerOrderId }, 'Capture for unknown order');
        return 'ignored';
      }
      const { order, payment } = found;

      // Idempotency: this gateway payment was already applied.
      const existing = await tx.paymentTransaction.findUnique({
        where: { provider_type_providerReference: { provider, type: 'CHARGE', providerReference: gp.providerPaymentId } },
      });
      if (existing?.status === 'SUCCESS') return 'duplicate';

      const txnData = {
        paymentId: payment.id,
        orderId: order.id,
        provider,
        providerReference: gp.providerPaymentId,
        type: 'CHARGE' as const,
        status: 'SUCCESS' as const,
        amount: new Prisma.Decimal(gp.amountPaise).div(100),
        method: gp.method,
        rawPayload: (gp.raw ?? {}) as Prisma.InputJsonValue,
      };
      if (existing) await tx.paymentTransaction.update({ where: { id: existing.id }, data: txnData });
      else await tx.paymentTransaction.create({ data: txnData });

      if (gp.amountPaise !== toPaise(payment.amount) || gp.currency !== payment.currency) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { requiresAttention: true, failureCode: 'AMOUNT_MISMATCH', failureReason: `Captured ${gp.amountPaise} ${gp.currency} paise for a ${payment.amount} ${payment.currency} payment` },
        });
        await this.audit.record(tx, { tenantId: payment.tenantId, actor, action: 'PAYMENT_AMOUNT_MISMATCH', entityType: 'Payment', entityId: payment.id, newValue: { captured: gp.amountPaise, expected: toPaise(payment.amount) } });
        return 'mismatch';
      }

      await tx.paymentOrder.update({ where: { id: order.id }, data: { status: 'SUCCESS' } });

      if (payment.status === 'SUCCESS' || payment.status === 'REFUNDED') {
        // A second capture on an already-settled payment (e.g. customer paid twice).
        await this.flagForRefund(tx, payment, actor, 'DUPLICATE_CAPTURE', 'A second capture was received for an already settled payment. Refund required.');
        return 'needs_attention';
      }
      return this.applyToInstallment(tx, payment, gp.method, actor);
    });
  }

  /**
   * Marks a payment successful and settles its installment. Used for verified
   * online captures and for staff-recorded counter payments.
   */
  async applyToInstallment(tx: Tx, payment: Payment, method: PaymentMethod | null, actor: AuditActor): Promise<SettlementOutcome> {
    const enrollment = await this.ledger.lockEnrollment(tx, payment.enrollmentId);
    await lockRow(tx, 'installments', payment.installmentId);
    const installment = await tx.installment.findUniqueOrThrow({ where: { id: payment.installmentId } });

    if (installment.status === 'PAID' || installment.status === 'CANCELLED' || ['CANCELLED', 'REDEEMED'].includes(enrollment.status) || (enrollment.contributionModel==='FLEXIBLE_CONTRIBUTION'&&(enrollment.status==='MATURED'||enrollment.maturityDate<=businessToday()))) {
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'SUCCESS', method, paidAt: new Date() } });
      await this.flagForRefund(tx, payment, actor, 'INSTALLMENT_NOT_PAYABLE', 'Money was received but the installment was already settled or the enrollment is closed. Refund required.');
      return 'needs_attention';
    }

    const scheme = await tx.scheme.findUniqueOrThrow({ where: { id: enrollment.schemeId }, select: { name: true } });
    const receiptNumber = await this.sequences.next(tx, payment.tenantId, 'RECEIPT');
    const paidAt = new Date();

    // Gold is credited at the rate quoted when the payment was created, never today's rate.
    const weight = payment.goldRate ? goldWeight(payment.amount, payment.goldRate) : null;
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'SUCCESS', method, paidAt, receiptNumber, failureCode: null, failureReason: null, ...(weight && { goldWeight: weight }) },
    });
    await tx.installment.update({ where: { id: installment.id }, data: { status: 'PAID', paidAt, paymentId: payment.id } });

    await this.ledger.post(tx, {
      enrollmentId: enrollment.id,
      type: 'INSTALLMENT_PAYMENT',
      direction: 'CREDIT',
      amount: payment.amount,
      description: `Installment ${installment.sequence} of ${enrollment.installmentCount} · ${scheme.name}`,
      reference: receiptNumber,
      installmentId: installment.id,
      paymentId: payment.id,
      createdById: payment.recordedById,
      goldWeight: weight,
    });

    const paidInstallments = enrollment.paidInstallments + 1;
    const status = enrollment.contributionModel!=='FLEXIBLE_CONTRIBUTION'&&paidInstallments >= enrollment.installmentCount ? 'COMPLETED' : 'ACTIVE';
    await tx.enrollment.update({
      where: { id: enrollment.id },
      data: { totalPaid: enrollment.totalPaid.plus(payment.amount), paidInstallments, status: enrollment.status === 'MATURED' ? 'MATURED' : status },
    });

    await this.notifications.notify(tx, {
      tenantId: payment.tenantId,
      customerId: payment.customerId,
      type: 'PAYMENT_SUCCESS',
      title: 'Payment received',
      body: `We received ${formatINR(payment.amount)} for installment ${installment.sequence} of ${scheme.name}. Receipt ${receiptNumber}.`,
      data: { paymentId: payment.id, enrollmentId: enrollment.id, receiptNumber },
      dedupeKey: `payment-success:${payment.id}`,
    });
    await this.audit.record(tx, {
      tenantId: payment.tenantId, actor, action: 'PAYMENT_SUCCEEDED', entityType: 'Payment', entityId: payment.id,
      oldValue: { status: payment.status }, newValue: { status: 'SUCCESS', receiptNumber, method, channel: updatedPayment.channel },
    });
    await this.audit.record(tx, {
      tenantId: payment.tenantId, actor, action: 'INSTALLMENT_MARKED_PAID', entityType: 'Installment', entityId: installment.id,
      oldValue: { status: installment.status }, newValue: { status: 'PAID', paymentId: payment.id, sequence: installment.sequence },
    });
    return 'applied';
  }

  private async flagForRefund(tx: Tx, payment: Payment, actor: AuditActor, code: string, reason: string) {
    await tx.payment.update({ where: { id: payment.id }, data: { requiresAttention: true, failureCode: code, failureReason: reason } });
    await this.audit.record(tx, { tenantId: payment.tenantId, actor, action: 'PAYMENT_REQUIRES_ATTENTION', entityType: 'Payment', entityId: payment.id, newValue: { code, reason } });
  }

  /** Handles a verified failed gateway payment. */
  async applyFailure(provider: string, gp: GatewayPayment, actor: AuditActor): Promise<SettlementOutcome> {
    return this.prisma.runInTransaction(async (tx) => {
      const found = await this.findPaymentByOrder(tx, provider, gp.providerOrderId);
      if (!found) return 'ignored';
      const { order, payment } = found;

      const existing = await tx.paymentTransaction.findUnique({
        where: { provider_type_providerReference: { provider, type: 'CHARGE', providerReference: gp.providerPaymentId } },
      });
      if (existing) return 'duplicate';
      await tx.paymentTransaction.create({
        data: {
          paymentId: payment.id, orderId: order.id, provider, providerReference: gp.providerPaymentId, type: 'CHARGE', status: 'FAILED',
          amount: new Prisma.Decimal(gp.amountPaise).div(100), method: gp.method, rawPayload: (gp.raw ?? {}) as Prisma.InputJsonValue,
        },
      });

      // A later success on the same order may still arrive; only in-flight payments move to FAILED.
      if (payment.status !== 'INITIATED' && payment.status !== 'PENDING') return 'duplicate';
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', method: gp.method, failureCode: gp.errorCode ?? 'PAYMENT_FAILED', failureReason: gp.errorDescription ?? 'The payment could not be completed' },
      });
      await tx.paymentOrder.update({ where: { id: order.id }, data: { status: 'FAILED' } });
      await this.notifications.notify(tx, {
        tenantId: payment.tenantId,
        customerId: payment.customerId,
        type: 'PAYMENT_FAILURE',
        title: 'Payment unsuccessful',
        body: `Your payment of ${formatINR(payment.amount)} could not be completed. No money was deducted by us — please try again.`,
        data: { paymentId: payment.id, installmentId: payment.installmentId },
        dedupeKey: `payment-failed:${payment.id}`,
      });
      await this.audit.record(tx, {
        tenantId: payment.tenantId, actor, action: 'PAYMENT_FAILED', entityType: 'Payment', entityId: payment.id,
        oldValue: { status: payment.status }, newValue: { status: 'FAILED', code: gp.errorCode },
      });
      return 'failed';
    });
  }

  /**
   * Applies a processed refund: reverses the installment settlement and posts a
   * ledger DEBIT. Idempotent on the gateway refund id.
   */
  async applyRefund(provider: string, refund: GatewayRefund, actor: AuditActor, reason?: string): Promise<SettlementOutcome> {
    return this.prisma.runInTransaction(async (tx) => {
      const charge = await tx.paymentTransaction.findUnique({
        where: { provider_type_providerReference: { provider, type: 'CHARGE', providerReference: refund.providerPaymentId } },
      });
      if (!charge) return 'ignored';
      await lockRow(tx, 'payments', charge.paymentId);
      const payment = await tx.payment.findUniqueOrThrow({ where: { id: charge.paymentId } });

      const existing = await tx.paymentTransaction.findUnique({
        where: { provider_type_providerReference: { provider, type: 'REFUND', providerReference: refund.providerRefundId } },
      });
      if (existing?.status === 'SUCCESS') return 'duplicate';
      const status = refund.status === 'processed' ? 'SUCCESS' : refund.status === 'failed' ? 'FAILED' : 'PENDING';
      const data = {
        paymentId: payment.id, provider, providerReference: refund.providerRefundId, type: 'REFUND' as const, status: status as 'SUCCESS' | 'FAILED' | 'PENDING',
        amount: new Prisma.Decimal(refund.amountPaise).div(100), rawPayload: (refund.raw ?? {}) as Prisma.InputJsonValue,
      };
      if (existing) await tx.paymentTransaction.update({ where: { id: existing.id }, data });
      else await tx.paymentTransaction.create({ data });
      if (status !== 'SUCCESS') return status === 'FAILED' ? 'failed' : 'ignored';

      await this.reverseSettlement(tx, payment, refund.providerRefundId, actor, reason);
      return 'applied';
    });
  }

  /** Reverses a settled payment inside an open transaction (payment row already locked). */
  async reverseSettlement(tx: Tx, payment: Payment, refundReference: string, actor: AuditActor, reason?: string) {
    if (payment.status === 'REFUNDED') return;
    const settledInstallment = await tx.installment.findFirst({ where: { paymentId: payment.id } });

    if (settledInstallment) {
      const enrollment = await this.ledger.lockEnrollment(tx, payment.enrollmentId);
      if (enrollment.status === 'REDEEMED') throw AppException.unprocessable('ENROLLMENT_REDEEMED', 'Redeemed enrollments cannot be refunded');
      await this.ledger.post(tx, {
        enrollmentId: enrollment.id,
        type: 'REFUND',
        direction: 'DEBIT',
        amount: payment.amount,
        description: `Refund of installment ${settledInstallment.sequence}${reason ? ` · ${reason}` : ''}`.slice(0, 300),
        reference: refundReference,
        installmentId: settledInstallment.id,
        paymentId: payment.id,
        goldWeight: payment.goldWeight,
      });
      await tx.installment.update({ where: { id: settledInstallment.id }, data: { status: 'PENDING', paidAt: null, paymentId: null } });
      const paidInstallments = enrollment.paidInstallments - 1;
      await tx.enrollment.update({
        where: { id: enrollment.id },
        data: {
          totalPaid: enrollment.totalPaid.minus(payment.amount),
          paidInstallments,
          status: paidInstallments === 0 ? 'PENDING_PAYMENT' : enrollment.status === 'COMPLETED' ? 'ACTIVE' : enrollment.status,
        },
      });
    }
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED', refundedAmount: payment.amount, requiresAttention: false } });
    await this.audit.record(tx, {
      tenantId: payment.tenantId, actor, action: 'PAYMENT_REFUNDED', entityType: 'Payment', entityId: payment.id,
      oldValue: { status: payment.status }, newValue: { status: 'REFUNDED', refundReference, reason, installmentReversed: !!settledInstallment },
    });
  }
}
