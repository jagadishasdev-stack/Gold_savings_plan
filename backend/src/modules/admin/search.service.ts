import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { normaliseMobile } from '../../common/utils/mask';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TAKE = 6;

/**
 * Global console search. One query string is matched against customers (name,
 * mobile, customer ID), enrollments, payments (receipt, gateway ID, payment ID),
 * orders and products (SKU). Each group is returned only when the user may see it.
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(actor: StaffActor, raw: string) {
    const q = raw.trim();
    if (q.length < 2) return { query: q, groups: [] };
    const can = (p: string) => actor.permissions.includes(p);
    const tenantId = actor.tenantId;
    const b = actor.branchId ? { branchId: actor.branchId } : {};
    const upper = q.toUpperCase();
    const mobile = normaliseMobile(q);
    const digits = q.replace(/\D/g, '');
    const isUuid = UUID_RE.test(q);

    const tasks: Promise<{ type: string; label: string; items: unknown[] }>[] = [];

    if (can(PERMISSIONS.CUSTOMERS_READ)) {
      const or: Prisma.CustomerWhereInput[] = [{ fullName: { contains: q, mode: 'insensitive' } }, { customerCode: { contains: upper } }, { email: { contains: q.toLowerCase() } }];
      if (mobile) or.push({ mobile });
      else if (digits.length >= 4) or.push({ mobile: { contains: digits } });
      if (isUuid) or.push({ id: q });
      tasks.push(
        this.prisma.customer
          .findMany({
            where: { tenantId, ...b, status: { not: 'DELETED' }, OR: or },
            select: {
              id: true, fullName: true, customerCode: true, mobile: true, status: true,
              _count: { select: { enrollments: { where: { status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } } }, orders: true, payments: { where: { status: 'SUCCESS' } } } },
            },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
          .then((items) => ({
            type: 'customers', label: 'Customers',
            items: items.map(({ _count, ...c }) => ({ ...c, activeSchemes: _count.enrollments, orders: _count.orders, transactions: _count.payments, url: `/admin/customers/${c.id}` })),
          })),
      );
    }

    if (can(PERMISSIONS.ENROLLMENTS_READ)) {
      tasks.push(
        this.prisma.enrollment
          .findMany({
            where: {
              tenantId, ...b,
              OR: [
                { enrollmentNumber: { contains: upper } },
                ...(isUuid ? [{ id: q }] : []),
                ...(mobile ? [{ customer: { mobile } }] : []),
              ],
            },
            select: { id: true, enrollmentNumber: true, status: true, scheme: { select: { name: true } }, customer: { select: { fullName: true } } },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
          .then((items) => ({ type: 'enrollments', label: 'Scheme enrollments', items: items.map((e) => ({ ...e, url: `/admin/enrollments/${e.id}` })) })),
      );
    }

    if (can(PERMISSIONS.SCHEMES_READ)) {
      tasks.push(
        this.prisma.scheme
          .findMany({
            where: { tenantId, deletedAt: null, OR: [{ name: { contains: q, mode: 'insensitive' } }, { code: { contains: upper } }] },
            select: { id: true, name: true, code: true, status: true },
            take: TAKE,
          })
          .then((items) => ({ type: 'schemes', label: 'Schemes', items: items.map((s) => ({ ...s, url: `/admin/schemes/${s.id}` })) })),
      );
    }

    if (can(PERMISSIONS.PAYMENTS_READ)) {
      const or: Prisma.PaymentWhereInput[] = [
        { receiptNumber: { contains: upper } },
        { transactions: { some: { providerReference: { contains: q } } } },
        { orders: { some: { providerOrderId: { contains: q } } } },
      ];
      if (isUuid) or.push({ id: q });
      if (mobile) or.push({ customer: { mobile } });
      tasks.push(
        this.prisma.payment
          .findMany({
            where: { tenantId, ...b, OR: or },
            select: { id: true, receiptNumber: true, amount: true, status: true, paidAt: true, createdAt: true, customer: { select: { fullName: true } }, installment: { select: { sequence: true } } },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
          .then((items) => ({ type: 'payments', label: 'Payments & transactions', items: items.map((p) => ({ ...p, url: `/admin/payments?search=${encodeURIComponent(p.receiptNumber ?? p.id)}` })) })),
      );
    }

    if (can(PERMISSIONS.ORDERS_READ)) {
      const or: Prisma.OrderWhereInput[] = [{ orderNumber: { contains: upper } }, { items: { some: { sku: upper } } }];
      if (isUuid) or.push({ id: q });
      if (mobile) or.push({ customer: { mobile } });
      tasks.push(
        this.prisma.order
          .findMany({
            where: { tenantId, ...b, OR: or },
            select: { id: true, orderNumber: true, status: true, total: true, placedAt: true, customer: { select: { fullName: true } } },
            take: TAKE,
            orderBy: { createdAt: 'desc' },
          })
          .then((items) => ({ type: 'orders', label: 'Orders', items: items.map((o) => ({ ...o, url: `/admin/orders/${o.id}` })) })),
      );
    }

    if (can(PERMISSIONS.PRODUCTS_READ)) {
      tasks.push(
        this.prisma.product
          .findMany({
            where: { tenantId, deletedAt: null, OR: [{ sku: { contains: upper } }, { name: { contains: q, mode: 'insensitive' } }] },
            select: { id: true, name: true, sku: true, status: true, finalPrice: true },
            take: TAKE,
            orderBy: { updatedAt: 'desc' },
          })
          .then((items) => ({ type: 'products', label: 'Products', items: items.map((p) => ({ ...p, url: `/admin/products/${p.id}` })) })),
      );
    }

    const groups = (await Promise.all(tasks)).filter((g) => g.items.length);
    return { query: q, groups };
  }
}
