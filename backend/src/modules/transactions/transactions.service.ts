import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer, scopeOf } from '../../common/context/actor';
import { paginate } from '../../common/dto/pagination.dto';
import { PaymentsService } from '../payments/payments.service';
import { TransactionQueryDto } from './transaction.dto';

export interface TransactionRow {
  id: string;
  kind: 'PAYMENT' | 'LEDGER';
  category: string;
  occurredAt: Date;
  amount: Prisma.Decimal;
  direction: 'CREDIT' | 'DEBIT';
  status: string;
  method: string | null;
  channel: string | null;
  reference: string | null;
  enrollmentId: string;
  enrollmentNumber: string;
  schemeId: string;
  schemeName: string;
  installmentSequence: number | null;
  customerId: string;
  customerName: string;
  hasReceipt: boolean;
}

/**
 * Unified financial history: every payment attempt (with its status) plus all
 * non-installment ledger movements (refunds, adjustments, benefits, redemptions).
 */
@Injectable()
export class TransactionsService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  async list(actor: Actor, q: TransactionQueryDto) {
    const scope = scopeOf(actor);
    const pScope = [Prisma.sql`p.tenant_id = ${scope.tenantId}::uuid`];
    const lScope = [Prisma.sql`l.tenant_id = ${scope.tenantId}::uuid`, Prisma.sql`l.type <> 'INSTALLMENT_PAYMENT'`];
    if (scope.customerId) {
      pScope.push(Prisma.sql`p.customer_id = ${scope.customerId}::uuid`);
      lScope.push(Prisma.sql`l.customer_id = ${scope.customerId}::uuid`);
    }
    if (scope.branchId) {
      pScope.push(Prisma.sql`p.branch_id = ${scope.branchId}::uuid`);
      lScope.push(Prisma.sql`l.branch_id = ${scope.branchId}::uuid`);
    }

    const outer: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (q.type) outer.push(Prisma.sql`t.category = ${q.type}`);
    if (q.status) outer.push(Prisma.sql`t.status = ${q.status}`);
    if (q.schemeId) outer.push(Prisma.sql`t."schemeId" = ${q.schemeId}::uuid`);
    if (q.enrollmentId) outer.push(Prisma.sql`t."enrollmentId" = ${q.enrollmentId}::uuid`);
    if (!isCustomer(actor) && q.customerId) outer.push(Prisma.sql`t."customerId" = ${q.customerId}::uuid`);
    if (q.from) outer.push(Prisma.sql`t."occurredAt" >= ${new Date(q.from)}`);
    if (q.to) outer.push(Prisma.sql`t."occurredAt" <= ${new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`)}`);
    if (q.search) {
      const like = `%${q.search.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
      outer.push(Prisma.sql`(t.reference ILIKE ${like} OR t.id::text ILIKE ${like} OR t."enrollmentNumber" ILIKE ${like} OR t."providerRef" ILIKE ${like})`);
    }

    const union = Prisma.sql`
      SELECT p.id, 'PAYMENT' AS kind, 'INSTALLMENT' AS category, COALESCE(p.paid_at, p.created_at) AS "occurredAt",
             p.amount, 'CREDIT' AS direction, p.status::text AS status, p.method::text AS method, p.channel::text AS channel,
             p.receipt_number AS reference, e.id AS "enrollmentId", e.enrollment_number AS "enrollmentNumber",
             s.id AS "schemeId", s.name AS "schemeName", i.sequence AS "installmentSequence",
             c.id AS "customerId", c.full_name AS "customerName", (p.receipt_number IS NOT NULL) AS "hasReceipt",
             (SELECT o.provider_order_id FROM payment_orders o WHERE o.payment_id = p.id ORDER BY o.created_at DESC LIMIT 1) AS "providerRef"
        FROM payments p
        JOIN enrollments e ON e.id = p.enrollment_id
        JOIN schemes s ON s.id = e.scheme_id
        JOIN installments i ON i.id = p.installment_id
        JOIN customers c ON c.id = p.customer_id
       WHERE ${Prisma.join(pScope, ' AND ')}
      UNION ALL
      SELECT l.id, 'LEDGER', l.type::text, l.created_at, l.amount, l.direction::text, 'SUCCESS', NULL, NULL,
             COALESCE(l.reference, l.entry_number), e.id, e.enrollment_number, s.id, s.name, NULL,
             c.id, c.full_name, FALSE, l.entry_number
        FROM ledger_entries l
        JOIN enrollments e ON e.id = l.enrollment_id
        JOIN schemes s ON s.id = e.scheme_id
        JOIN customers c ON c.id = l.customer_id
       WHERE ${Prisma.join(lScope, ' AND ')}`;

    const where = Prisma.join(outer, ' AND ');
    const order = q.order === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
    const [rows, count] = await Promise.all([
      this.prisma.$queryRaw<(TransactionRow & { providerRef: string | null })[]>`
        SELECT * FROM (${union}) t WHERE ${where}
        ORDER BY t."occurredAt" ${order}, t.id
        LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
      this.prisma.$queryRaw<{ total: bigint }[]>`SELECT COUNT(*)::bigint AS total FROM (${union}) t WHERE ${where}`,
    ]);
    const items = rows.map(({ providerRef, ...r }) => ({ ...r, amount: new Prisma.Decimal(r.amount), ...(isCustomer(actor) && { customerName: undefined }) }));
    return paginate(items, Number(count[0]?.total ?? 0), q);
  }

  async get(actor: Actor, id: string) {
    const payment = await this.prisma.payment.findFirst({ where: { id, ...scopeOf(actor) }, select: { id: true } });
    if (payment) return { kind: 'PAYMENT', payment: await this.payments.get(actor, id) };
    const entry = await this.prisma.ledgerEntry.findFirst({
      where: { id, ...scopeOf(actor) },
      include: { enrollment: { select: { id: true, enrollmentNumber: true, scheme: { select: { name: true } } } } },
    });
    if (!entry) throw AppException.notFound('Transaction');
    return { kind: 'LEDGER', entry };
  }
}
