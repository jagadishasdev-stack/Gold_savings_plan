import { Inject, Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { Actor, CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { fromPaise, toPaise } from '../../common/utils/money';
import { AuditActor, AuditService } from '../audit-logs/audit.service';
import { NotificationService } from '../notifications/notification.service';
import { PAYMENT_GATEWAY, PaymentGatewayService, GatewayPayment, GatewayRefund } from './gateways/payment-gateway';
import { VerifyCheckoutDto } from './dto/payment.dto';

@Injectable()
export class OrderPaymentsService {
  private readonly logger = new Logger(OrderPaymentsService.name);
  private running = false;
  private reconciliationCursor: string | undefined;
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayService) {}

  async owned(actor: Actor, id: string) {
    const order = await this.prisma.order.findFirst({ where: { id, tenantId: actor.tenantId,
      ...(actor.type === 'customer' ? { customerId: actor.id } : actor.branchId ? { branchId: actor.branchId } : {}) }, include: { checkout: { include: { captures: true } } } });
    if (!order) throw AppException.notFound('Order');
    return order;
  }

  async start(actor: CustomerActor, id: string) {
    await this.owned(actor, id);
    return this.prisma.runInTransaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
      const o = await tx.order.findUniqueOrThrow({ where: { id }, include: { checkout: true } });
      if (o.paymentStatus !== 'PENDING' || ['CANCELLED','RETURNED','RETURN_REQUESTED'].includes(o.status)) throw AppException.conflict('ORDER_NOT_PAYABLE', 'This order is not available for payment');
      if (o.checkout && o.checkout.provider !== this.gateway.provider) throw AppException.conflict('PROVIDER_CHANGED', 'Contact the showroom to complete this payment');
      const checkout = o.checkout ?? await tx.orderCheckout.create({ data: { orderId: id, provider: this.gateway.provider,
        providerOrderId: (await this.gateway.createOrder({ amountPaise: toPaise(o.total), currency: o.currency, receipt: o.orderNumber, notes: { orderId: id, tenantId: o.tenantId } })).providerOrderId } });
      await tx.order.update({ where: { id }, data: { paymentMode: 'ONLINE' } });
      if (!o.checkout) await this.audit.record(tx, { tenantId: o.tenantId, actor, action: 'ORDER_PAYMENT_STARTED', entityType: 'Order', entityId: id, newValue: { provider: checkout.provider, providerOrderId: checkout.providerOrderId } });
      return this.gateway.checkoutParams({ providerOrderId: checkout.providerOrderId, amountPaise: toPaise(o.total), currency: o.currency });
    }, 30000);
  }

  async verify(actor: CustomerActor, id: string, dto: VerifyCheckoutDto) {
    const o = await this.owned(actor, id);
    if (!o.checkout || o.checkout.providerOrderId !== dto.providerOrderId || !this.gateway.verifyCheckoutSignature(dto)) throw AppException.forbidden('Invalid payment signature');
    const p = await this.gateway.fetchPayment(dto.providerPaymentId);
    if (p.providerOrderId !== o.checkout.providerOrderId) throw AppException.forbidden('Payment does not belong to this order');
    await this.capture(this.gateway.provider, p, actor);
    return this.status(actor, id);
  }

  async status(actor: Actor, id: string) {
    let o = await this.owned(actor, id);
    if (o.checkout && o.checkout.provider === this.gateway.provider && o.paymentStatus === 'PENDING') {
      const payments = await this.gateway.fetchOrderPayments(o.checkout.providerOrderId);
      for (const p of payments) await this.capture(this.gateway.provider, p, { type: 'system' });
      o = await this.owned(actor, id);
    }
    return { orderId: o.id, paymentStatus: o.paymentStatus, paymentMode: o.paymentMode, captures: o.checkout?.captures.map(c => ({ id: c.id, amount: c.amount, applied: c.applied, requiresAttention: c.requiresAttention, refundState: c.refundState })) ?? [] };
  }

  async capture(provider: string, p: GatewayPayment, actor: AuditActor): Promise<string | null> {
    const checkout = await this.prisma.orderCheckout.findFirst({ where: { provider, providerOrderId: p.providerOrderId } });
    if (!checkout) return null;
    if (p.status !== 'captured') return 'not_captured';
    if (!Number.isSafeInteger(p.amountPaise) || p.amountPaise <= 0) throw new Error('Invalid gateway amount');
    return this.prisma.runInTransaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${checkout.orderId}::uuid FOR UPDATE`;
      if (await tx.orderCapture.findUnique({ where: { providerPaymentId: p.providerPaymentId } })) return 'duplicate';
      const o = await tx.order.findUniqueOrThrow({ where: { id: checkout.orderId } });
      const applicable = o.paymentStatus === 'PENDING' && !['CANCELLED','RETURNED','RETURN_REQUESTED'].includes(o.status) && toPaise(o.total) === p.amountPaise && o.currency === p.currency;
      await tx.orderCapture.create({ data: { checkoutId: checkout.id, providerPaymentId: p.providerPaymentId, amount: fromPaise(p.amountPaise), currency: p.currency, applied: applicable, requiresAttention: !applicable } });
      if (applicable) {
        await tx.order.update({ where: { id: o.id }, data: { paymentStatus: 'PAID', paymentMode: 'ONLINE', paymentMethod: p.method, paymentReference: p.providerPaymentId, paidAt: new Date() } });
        await this.notifications.notify(tx, { tenantId: o.tenantId, customerId: o.customerId, type: 'ORDER_UPDATE', title: 'Order payment received', body: `Payment received for order ${o.orderNumber}.`, data: { orderId: o.id, link: `/orders/${o.id}` }, dedupeKey: `order-paid:${o.id}` });
      }
      await this.audit.record(tx, { tenantId: o.tenantId, actor, action: applicable ? 'ORDER_PAYMENT_VERIFIED' : 'ORDER_PAYMENT_REQUIRES_ATTENTION', entityType: 'Order', entityId: o.id, newValue: { providerPaymentId: p.providerPaymentId, amount: fromPaise(p.amountPaise), applied: applicable } });
      return applicable ? 'paid' : 'requires_attention';
    });
  }

  async refund(actor: StaffActor, orderId: string, captureId: string, reason: string) {
    const order = await this.owned(actor, orderId);
    const capture = order.checkout?.captures.find(c => c.id === captureId);
    if (!capture || order.checkout?.provider !== this.gateway.provider) throw AppException.notFound('Online payment');
    if (capture.applied && !['CANCELLED','RETURNED','RETURN_REQUESTED'].includes(order.status)) throw AppException.conflict('CANCEL_FIRST', 'Cancel the order or process its return before refunding');
    const claim = await this.prisma.orderCapture.updateMany({ where: { id: captureId, refundState: 'NONE' }, data: { refundState: 'REQUESTED' } });
    if (!claim.count) throw AppException.conflict('REFUND_IN_PROGRESS', 'Refund already requested. Wait for confirmation before retrying.');
    await this.audit.record(null, { tenantId: order.tenantId, actor, action: 'ORDER_REFUND_REQUESTED', entityType: 'Order', entityId: orderId, newValue: { captureId, reason } });
    try {
      const refund = await this.gateway.refund({ providerPaymentId: capture.providerPaymentId, amountPaise: toPaise(capture.amount), notes: { reason, orderId } });
      await this.applyRefund(this.gateway.provider, refund, actor);
    } catch {
      // An HTTP timeout may mean the provider accepted the refund. Do not issue it twice.
      await this.prisma.orderCapture.updateMany({ where: { id: captureId, refundState: 'REQUESTED' }, data: { refundState: 'UNKNOWN', requiresAttention: true } });
      throw AppException.conflict('REFUND_CONFIRMATION_PENDING', 'Check the gateway refund status; its webhook will confirm completion.');
    }
    return this.status(actor, orderId);
  }

  async applyRefund(provider: string, refund: GatewayRefund, actor: AuditActor): Promise<string | null> {
    const c = await this.prisma.orderCapture.findFirst({ where: { providerPaymentId: refund.providerPaymentId, checkout: { provider } }, include: { checkout: true } });
    if (!c) return null;
    return this.prisma.runInTransaction(async tx => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${c.checkout.orderId}::uuid FOR UPDATE`;
      const current = await tx.orderCapture.findUniqueOrThrow({ where: { id: c.id } });
      if (current.refundState === 'PROCESSED') return 'duplicate';
      if (refund.amountPaise !== toPaise(c.amount)) throw new Error('Partial refunds require manual reconciliation');
      const done = refund.status === 'processed';
      await tx.orderCapture.update({ where: { id: c.id }, data: { providerRefundId: refund.providerRefundId, refundState: refund.status.toUpperCase(), requiresAttention: refund.status === 'failed' || (!done && c.requiresAttention) } });
      const o = await tx.order.findUniqueOrThrow({ where: { id: c.checkout.orderId } });
      if (done && c.applied) await tx.order.update({ where: { id: o.id }, data: { paymentStatus: 'REFUNDED' } });
      await this.audit.record(tx, { tenantId: o.tenantId, actor, action: done ? 'ORDER_REFUND_CONFIRMED' : 'ORDER_REFUND_UPDATED', entityType: 'Order', entityId: o.id, newValue: { captureId: c.id, status: refund.status } });
      return refund.status;
    });
  }

  @Interval(60000)
  async reconcile() {
    if (this.running || process.env.NODE_ENV === 'test') return;
    this.running = true;
    try {
      const rows = await this.prisma.orderCheckout.findMany({ where: { provider: this.gateway.provider, order: { paymentStatus: 'PENDING' }, ...(this.reconciliationCursor && { id: { gt: this.reconciliationCursor } }) }, take: 100, orderBy: { id: 'asc' } });
      for (const row of rows) {
        try { for (const p of await this.gateway.fetchOrderPayments(row.providerOrderId)) await this.capture(row.provider, p, { type: 'system' }); }
        catch { this.logger.warn(`Order payment reconciliation failed: ${row.orderId}`); }
      }
      this.reconciliationCursor = rows.length === 100 ? rows[rows.length - 1].id : undefined;
    } catch { this.logger.warn('Order payment reconciliation unavailable; retrying next interval'); }
    finally { this.running = false; }
  }
}
