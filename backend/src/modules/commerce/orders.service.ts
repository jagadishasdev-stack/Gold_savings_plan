import { HttpStatus, Injectable } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { formatINR, money, ZERO } from '../../common/utils/money';
import { PrismaService, Tx } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AuditService } from '../audit-logs/audit.service';
import { NotificationService } from '../notifications/notification.service';
import { InventoryService } from './inventory.service';
import { CouponsService } from './coupons.service';
import { PricingService } from './pricing.service';
import { CheckoutDto, OrderPaymentDto, OrderQueryDto } from './shop.dto';

/** Allowed order status transitions. Every change is written to order_status_history. */
export const ORDER_FLOW: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'CANCELLED'],
  PROCESSING: ['READY_FOR_PICKUP', 'SHIPPED', 'CANCELLED'],
  READY_FOR_PICKUP: ['DELIVERED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURN_REQUESTED'],
  DELIVERED: ['RETURN_REQUESTED'],
  RETURN_REQUESTED: ['RETURNED', 'DELIVERED'],
  CANCELLED: [],
  RETURNED: [],
};

const CUSTOMER_CANCELLABLE: OrderStatus[] = ['PLACED', 'CONFIRMED'];
/** Stock goes back on the shelf when an order is cancelled or a return is received. */
const RESTOCK_ON: OrderStatus[] = ['CANCELLED', 'RETURNED'];

const STATUS_MESSAGE: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'has been confirmed by the showroom',
  PROCESSING: 'is being prepared',
  READY_FOR_PICKUP: 'is ready for pickup at the showroom',
  SHIPPED: 'has been shipped',
  DELIVERED: 'has been delivered. Thank you for shopping with us!',
  CANCELLED: 'has been cancelled',
  RETURN_REQUESTED: 'return request has been received',
  RETURNED: 'return has been completed',
};

const ORDER_INCLUDE = {
  items: { orderBy: { name: 'asc' } },
  address: true,
  statusHistory: { orderBy: { createdAt: 'asc' } },
  branch: { select: { id: true, name: true, city: true, phone: true, address: true, openingHours: true } },
  customer: { select: { id: true, fullName: true, mobile: true, customerCode: true, email: true } },
} satisfies Prisma.OrderInclude;

type Who = { type: 'staff' | 'customer'; id: string; name: string };

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: PricingService,
    private readonly inventory: InventoryService,
    private readonly sequences: SequenceService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly coupons: CouponsService,
  ) {}

  // ─── Checkout ────────────────────────────────────────────────────────────

  /**
   * Places an order from the customer's cart in one transaction: the cart row is
   * locked (so a double-submit cannot create two orders), prices are recomputed on
   * the server, stock is decremented with row locks, and the cart is emptied.
   */
  async checkout(actor: CustomerActor, dto: CheckoutDto) {
    if (dto.fulfilment === 'DELIVERY' && !dto.address) throw AppException.unprocessable('ADDRESS_REQUIRED', 'Enter a delivery address');
    const branchId = dto.branchId ?? actor.branchId;
    if (dto.fulfilment === 'PICKUP' && !branchId) throw AppException.unprocessable('BRANCH_REQUIRED', 'Choose a showroom for pickup');
    if (branchId && !(await this.prisma.branch.count({ where: { id: branchId, tenantId: actor.tenantId, status: 'ACTIVE', deletedAt: null } }))) throw AppException.notFound('Branch');
    const customer = await this.prisma.customer.findUniqueOrThrow({ where: { id: actor.id } });

    const order = await this.prisma.runInTransaction(async (tx) => {
      const carts = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM carts WHERE customer_id = ${actor.id}::uuid FOR UPDATE`;
      if (!carts[0]) throw AppException.unprocessable('CART_EMPTY', 'Your cart is empty');
      const lines = await tx.cartItem.findMany({ where: { cartId: carts[0].id }, include: { product: { include: { images: { orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }], take: 1 } } }, variant: true }, orderBy: { createdAt: 'asc' } });
      if (!lines.length) throw AppException.unprocessable('CART_EMPTY', 'Your cart is empty');

      const [rates, offers] = await Promise.all([this.pricing.currentRates(actor.tenantId, tx), this.pricing.liveOffers(actor.tenantId, tx)]);
      const items: Prisma.OrderItemCreateWithoutOrderInput[] = [];
      let subtotal = ZERO;
      let discountTotal = ZERO;
      for (const l of lines) {
        const p = l.product;
        const ok = p.tenantId === actor.tenantId && !p.deletedAt && p.visible && p.status === 'ACTIVE' && (!l.variant || l.variant.status === 'ACTIVE');
        if (!ok) throw AppException.unprocessable('PRODUCT_UNAVAILABLE', `${p.name} is no longer available. Remove it from your cart to continue.`);
        const q = this.pricing.quote(p, rates, offers, l.variant);
        const unit = new Prisma.Decimal(q.price);
        const disc = new Prisma.Decimal(q.discount);
        subtotal = subtotal.plus(unit.mul(l.quantity));
        discountTotal = discountTotal.plus(disc.mul(l.quantity));
        items.push({
          product: { connect: { id: p.id } },
          ...(l.variant && { variant: { connect: { id: l.variant.id } } }),
          name: p.name, sku: l.variant?.sku ?? p.sku, variantName: l.variant?.name, imageUrl: p.images[0]?.url, purity: p.purity,
          netWeight: l.variant?.netWeight ?? p.netWeight, unitPrice: unit, discount: money(disc.mul(l.quantity)), quantity: l.quantity,
          lineTotal: money(unit.minus(disc).mul(l.quantity)),
          priceDetails: { ...q, offer: q.offer } as unknown as Prisma.InputJsonValue,
        });
      }
      subtotal = money(subtotal);
      // A coupon applies to the value left after automatic offers; its usage limit is checked under a row lock.
      const coupon = dto.couponCode ? await this.coupons.evaluate(tx, actor, dto.couponCode, money(subtotal.minus(discountTotal)), true) : null;
      discountTotal = money(discountTotal.plus(coupon?.discount ?? ZERO));
      const total = money(subtotal.minus(discountTotal));
      if (total.lte(0)) throw AppException.unprocessable('INVALID_TOTAL', 'These items cannot be ordered online. Please contact the showroom.');

      const created = await tx.order.create({
        data: {
          tenantId: actor.tenantId, branchId, customerId: actor.id, orderNumber: await this.sequences.next(tx, actor.tenantId, 'ORDER'),
          fulfilment: dto.fulfilment, subtotal, discountTotal, total, customerNotes: dto.notes,
          ...(coupon && { couponId: coupon.coupon.id, couponCode: coupon.coupon.code, couponDiscount: coupon.discount }),
          items: { create: items },
          ...(dto.fulfilment === 'DELIVERY' && dto.address && { address: { create: { ...dto.address, mobile: dto.address.mobile.slice(-10) } } }),
          statusHistory: { create: { toStatus: 'PLACED', actorType: 'CUSTOMER', actorId: actor.id, actorName: customer.fullName, note: 'Order placed' } },
        },
      });
      // Decrement stock line by line (row-locked; fails the whole order if anything ran out).
      for (const l of lines) {
        await this.inventory.move(tx, { tenantId: actor.tenantId, productId: l.productId, variantId: l.variantId, type: 'SALE', quantity: -l.quantity, orderId: created.id, reason: created.orderNumber });
      }
      await tx.cartItem.deleteMany({ where: { cartId: carts[0].id } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'ORDER_PLACED', entityType: 'Order', entityId: created.id, newValue: { orderNumber: created.orderNumber, total: created.total, items: lines.length, coupon: created.couponCode } });
      await this.notifications.notify(tx, {
        tenantId: actor.tenantId, customerId: actor.id, type: 'ORDER_UPDATE', title: `Order ${created.orderNumber} placed`,
        body: `We received your order for ${formatINR(total)}. ${dto.fulfilment === 'PICKUP' ? 'We will let you know when it is ready for pickup.' : 'We will keep you posted on delivery.'}`,
        data: { orderId: created.id, link: `/orders/${created.id}` },
      });
      return created;
    });
    return this.customerOrder(actor, order.id);
  }

  // ─── Customer views ──────────────────────────────────────────────────────

  async customerOrders(actor: CustomerActor, q: OrderQueryDto) {
    const where: Prisma.OrderWhereInput = { tenantId: actor.tenantId, customerId: actor.id, ...(q.status && { status: q.status }) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.order.findMany({ where, include: { items: { select: { name: true, imageUrl: true, quantity: true } } }, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.order.count({ where }),
    ]);
    return paginate(items.map((o) => ({ ...o, itemCount: o.items.reduce((n, i) => n + i.quantity, 0) })), total, q);
  }

  async customerOrder(actor: CustomerActor, id: string) {
    const o = await this.prisma.order.findFirst({ where: { id, tenantId: actor.tenantId, customerId: actor.id }, include: ORDER_INCLUDE });
    if (!o) throw AppException.notFound('Order');
    // Staff names stay internal; customers see "Showroom".
    return { ...o, statusHistory: o.statusHistory.map((h) => ({ ...h, actorId: undefined, actorName: h.actorType === 'USER' ? 'Showroom' : h.actorName })), canCancel: CUSTOMER_CANCELLABLE.includes(o.status) };
  }

  async customerCancel(actor: CustomerActor, id: string, reason: string) {
    const o = await this.prisma.order.findFirst({ where: { id, tenantId: actor.tenantId, customerId: actor.id } });
    if (!o) throw AppException.notFound('Order');
    if (!CUSTOMER_CANCELLABLE.includes(o.status)) throw AppException.unprocessable('ORDER_NOT_CANCELLABLE', 'This order can no longer be cancelled online. Please contact the showroom.');
    await this.transition(o.id, { type: 'customer', id: actor.id, name: actor.name }, 'CANCELLED', reason, actor.tenantId);
    return this.customerOrder(actor, id);
  }

  // ─── Staff ───────────────────────────────────────────────────────────────

  private staffScope(actor: StaffActor): Prisma.OrderWhereInput {
    return { tenantId: actor.tenantId, ...(actor.branchId && { branchId: actor.branchId }) };
  }

  async list(actor: StaffActor, q: OrderQueryDto) {
    const range = q.from || q.to ? { ...(q.from && { gte: new Date(`${q.from.slice(0, 10)}T00:00:00+05:30`) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999+05:30`) }) } : undefined;
    const where: Prisma.OrderWhereInput = {
      ...this.staffScope(actor),
      ...(q.status && { status: q.status }),
      ...(q.paymentStatus && { paymentStatus: q.paymentStatus }),
      ...(q.branchId && !actor.branchId && { branchId: q.branchId }),
      ...(q.customerId && { customerId: q.customerId }),
      ...(range && { createdAt: range }),
      ...(q.search && {
        OR: [
          { orderNumber: { contains: q.search.toUpperCase() } },
          { customer: { fullName: { contains: q.search, mode: 'insensitive' } } },
          { customer: { mobile: { contains: q.search } } },
          { items: { some: { sku: { contains: q.search.toUpperCase() } } } },
        ],
      }),
    };
    const [items, total, summary] = await this.prisma.$transaction([
      this.prisma.order.findMany({
        where,
        include: { customer: { select: { id: true, fullName: true, customerCode: true, mobile: true } }, branch: { select: { id: true, name: true } }, items: { select: { name: true, quantity: true } } },
        orderBy: { createdAt: q.order },
        ...skipTake(q),
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], where: this.staffScope(actor), _count: { _all: true }, orderBy: { status: 'asc' } }),
    ]);
    return {
      ...paginate(items.map((o) => ({ ...o, itemCount: o.items.reduce((n, i) => n + i.quantity, 0) })), total, q),
      statusCounts: Object.fromEntries(summary.map((s) => [s.status, (s._count as { _all: number })._all])),
    };
  }

  async get(actor: StaffActor, id: string) {
    const o = await this.prisma.order.findFirst({ where: { ...this.staffScope(actor), id }, include: ORDER_INCLUDE });
    if (!o) throw AppException.notFound('Order');
    return { ...o, nextStatuses: ORDER_FLOW[o.status] };
  }

  async updateStatus(actor: StaffActor, id: string, status: OrderStatus, note?: string) {
    const o = await this.prisma.order.findFirst({ where: { ...this.staffScope(actor), id } });
    if (!o) throw AppException.notFound('Order');
    await this.transition(id, { type: 'staff', id: actor.id, name: actor.name }, status, note, actor.tenantId);
    return this.get(actor, id);
  }

  /** Records a counter / offline payment against the order, or marks it refunded. */
  async recordPayment(actor: StaffActor, id: string, dto: OrderPaymentDto) {
    if (dto.status === 'REFUNDED' && !actor.permissions.includes('payments.refund')) throw AppException.forbidden('Refunds need the payments.refund permission');
    await this.prisma.runInTransaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM orders WHERE id = ${id}::uuid AND tenant_id = ${actor.tenantId}::uuid FOR UPDATE`;
      const o = rows[0] && (await tx.order.findFirst({ where: { ...this.staffScope(actor), id } }));
      if (!o) throw AppException.notFound('Order');
      if (o.paymentMode === 'ONLINE') throw AppException.conflict('ONLINE_PAYMENT', 'Use online payment verification or the gateway refund action for this order');
      if (dto.status === 'PAID') {
        if (o.paymentStatus === 'PAID') throw AppException.conflict('ALREADY_PAID', 'This order is already marked as paid');
        if (o.status === 'CANCELLED' || o.status === 'RETURNED') throw AppException.unprocessable('ORDER_CLOSED', 'Payments cannot be recorded on a cancelled or returned order');
        if (!dto.method) throw AppException.unprocessable('METHOD_REQUIRED', 'Choose how the customer paid');
      } else if (o.paymentStatus !== 'PAID') {
        throw AppException.unprocessable('NOT_PAID', 'Only a paid order can be refunded');
      } else if (!['CANCELLED', 'RETURNED', 'RETURN_REQUESTED'].includes(o.status)) {
        throw AppException.unprocessable('REFUND_NOT_ALLOWED', 'Cancel the order or complete the return before refunding');
      }
      const updated = await tx.order.update({
        where: { id },
        data: dto.status === 'PAID'
          ? { paymentStatus: 'PAID', paymentMethod: dto.method, paymentReference: dto.reference, paidAt: new Date() }
          : { paymentStatus: 'REFUNDED', paymentReference: dto.reference ?? o.paymentReference },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: dto.status === 'PAID' ? 'ORDER_PAYMENT_RECORDED' : 'ORDER_REFUNDED', entityType: 'Order', entityId: id,
        oldValue: { paymentStatus: o.paymentStatus }, newValue: { paymentStatus: updated.paymentStatus, method: dto.method, reference: dto.reference, amount: o.total, note: dto.note },
      });
    });
    return this.get(actor, id);
  }

  // ─── Status machine ──────────────────────────────────────────────────────

  private async transition(orderId: string, who: Who, to: OrderStatus, note: string | undefined, tenantId: string) {
    await this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
      const o = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
      if (o.status === to) throw AppException.conflict('NO_CHANGE', `The order is already ${to.toLowerCase().replace(/_/g, ' ')}`);
      if (!ORDER_FLOW[o.status].includes(to)) {
        throw new AppException('INVALID_TRANSITION', `An order that is ${o.status.toLowerCase().replace(/_/g, ' ')} cannot move to ${to.toLowerCase().replace(/_/g, ' ')}`, HttpStatus.UNPROCESSABLE_ENTITY, [], { allowed: ORDER_FLOW[o.status] });
      }
      if (to === 'READY_FOR_PICKUP' && o.fulfilment !== 'PICKUP') throw AppException.unprocessable('INVALID_TRANSITION', 'Only pickup orders can be marked ready for pickup');
      if (to === 'SHIPPED' && o.fulfilment !== 'DELIVERY') throw AppException.unprocessable('INVALID_TRANSITION', 'Only delivery orders can be shipped');
      // Pay-at-store orders are handed over only against payment.
      if (to === 'DELIVERED' && o.paymentStatus !== 'PAID' && o.status !== 'RETURN_REQUESTED') {
        throw AppException.unprocessable('PAYMENT_PENDING', 'Record the payment before marking the order delivered');
      }
      if (to === 'CANCELLED' && who.type === 'staff' && !note) throw AppException.unprocessable('REASON_REQUIRED', 'Give a reason for cancelling');

      await tx.order.update({ where: { id: orderId }, data: { status: to, ...(to === 'CANCELLED' && { cancelReason: note }) } });
      await tx.orderStatusHistory.create({
        data: { orderId, fromStatus: o.status, toStatus: to, note, actorType: who.type === 'staff' ? 'USER' : 'CUSTOMER', actorId: who.id, actorName: who.name },
      });
      if (RESTOCK_ON.includes(to)) {
        for (const i of o.items) {
          await this.inventory.move(tx, {
            tenantId, productId: i.productId, variantId: i.variantId, type: to === 'CANCELLED' ? 'CANCELLATION' : 'RETURN', quantity: i.quantity, orderId,
            reason: `${o.orderNumber} ${to.toLowerCase()}`, createdById: who.type === 'staff' ? who.id : null,
          });
        }
      }
      await this.audit.record(tx, {
        tenantId, actor: who, action: to === 'CANCELLED' ? 'ORDER_CANCELLED' : 'ORDER_STATUS_CHANGED', entityType: 'Order', entityId: orderId,
        oldValue: { status: o.status }, newValue: { status: to, note },
      });
      const msg = STATUS_MESSAGE[to];
      if (msg && who.type === 'staff') {
        await this.notifications.notify(tx, {
          tenantId, customerId: o.customerId, type: 'ORDER_UPDATE', title: `Order ${o.orderNumber}`,
          body: `Your order ${o.orderNumber} ${msg}${to === 'CANCELLED' && note ? ` Reason: ${note}` : ''}`,
          data: { orderId, link: `/orders/${orderId}`, status: to },
        });
      }
    });
  }
}
