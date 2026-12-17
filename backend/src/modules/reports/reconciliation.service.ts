import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { money } from '../../common/utils/money';
import { PrismaService } from '../../prisma/prisma.service';

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const fixed = (v: Prisma.Decimal.Value | null | undefined) => money(D(v)).toFixed(2);

interface EnrollmentRow {
  id: string;
  enrollmentNumber: string;
  customerName: string;
  status: string;
  paymentTotal: Prisma.Decimal;
  unappliedTotal: Prisma.Decimal;
  ledgerContributions: Prisma.Decimal;
  ledgerNet: Prisma.Decimal;
  totalPaid: Prisma.Decimal;
  ledgerBalance: Prisma.Decimal;
  ledgerGold: Prisma.Decimal;
  goldBalance: Prisma.Decimal;
}

/**
 * Read-only financial reconciliation. It compares independent sources of truth and
 * reports discrepancies; it never writes to financial records. Corrections go
 * through ledger adjustments (maker-checker) or refunds.
 */
@Injectable()
export class ReconciliationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Per enrollment:
   *  - applied payments (SUCCESS, not flagged for refund) = ledger installment credits − refund debits = cached totalPaid
   *  - ledger net (credits − debits) = cached ledgerBalance
   */
  async enrollments(actor: StaffActor, q: { page: number; limit: number; search?: string; branchId?: string; onlyDiscrepancies?: boolean }) {
    const tenantId = actor.tenantId;
    const branchId = actor.branchId ?? q.branchId;
    const branch = branchId ? Prisma.sql`AND e.branch_id = ${branchId}::uuid` : Prisma.empty;
    const search = q.search
      ? Prisma.sql`AND (e.enrollment_number ILIKE ${`%${q.search}%`} OR c.full_name ILIKE ${`%${q.search}%`} OR c.mobile LIKE ${`%${q.search}%`})`
      : Prisma.empty;
    const mismatch = q.onlyDiscrepancies ? Prisma.sql`WHERE NOT matches` : Prisma.empty;
    const base = Prisma.sql`
      WITH p AS (
        SELECT enrollment_id,
               SUM(amount) FILTER (WHERE status = 'SUCCESS' AND NOT requires_attention) AS paid,
               SUM(amount) FILTER (WHERE status = 'SUCCESS' AND requires_attention) AS unapplied
          FROM payments WHERE tenant_id = ${tenantId}::uuid GROUP BY enrollment_id
      ), l AS (
        SELECT enrollment_id,
               SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) AS net,
               SUM(CASE WHEN type = 'INSTALLMENT_PAYMENT' THEN amount WHEN type = 'REFUND' THEN -amount ELSE 0 END) AS contributions,
               SUM(CASE WHEN direction = 'CREDIT' THEN gold_weight ELSE -gold_weight END) AS gold
          FROM ledger_entries WHERE tenant_id = ${tenantId}::uuid GROUP BY enrollment_id
      ), rows AS (
        SELECT e.id, e.enrollment_number AS "enrollmentNumber", c.full_name AS "customerName", e.status::text AS status,
               COALESCE(p.paid, 0) AS "paymentTotal", COALESCE(p.unapplied, 0) AS "unappliedTotal",
               COALESCE(l.contributions, 0) AS "ledgerContributions", COALESCE(l.net, 0) AS "ledgerNet",
               e.total_paid AS "totalPaid", e.ledger_balance AS "ledgerBalance", e.created_at,
               COALESCE(l.gold, 0) AS "ledgerGold", e.gold_balance AS "goldBalance",
               (COALESCE(p.paid, 0) = COALESCE(l.contributions, 0) AND COALESCE(l.contributions, 0) = e.total_paid
                AND COALESCE(l.net, 0) = e.ledger_balance AND COALESCE(l.gold, 0) = e.gold_balance) AS matches
          FROM enrollments e
          JOIN customers c ON c.id = e.customer_id
          LEFT JOIN p ON p.enrollment_id = e.id
          LEFT JOIN l ON l.enrollment_id = e.id
         WHERE e.tenant_id = ${tenantId}::uuid ${branch} ${search}
      )`;
    const [items, counts] = await Promise.all([
      this.prisma.$queryRaw<(EnrollmentRow & { matches: boolean })[]>`${base}
        SELECT * FROM rows ${mismatch} ORDER BY matches ASC, created_at DESC, id
         LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`,
      this.prisma.$queryRaw<{ total: bigint; discrepancies: bigint }[]>`${base}
        SELECT COUNT(*) FILTER (WHERE true ${q.onlyDiscrepancies ? Prisma.sql`AND NOT matches` : Prisma.empty}) AS total,
               COUNT(*) FILTER (WHERE NOT matches) AS discrepancies
          FROM rows`,
    ]);
    const total = Number(counts[0]?.total ?? 0);
    return {
      items: items.map((r) => ({
        id: r.id, enrollmentNumber: r.enrollmentNumber, customerName: r.customerName, status: r.status,
        paymentTotal: fixed(r.paymentTotal), unappliedTotal: fixed(r.unappliedTotal),
        ledgerContributions: fixed(r.ledgerContributions), ledgerNet: fixed(r.ledgerNet),
        totalPaid: fixed(r.totalPaid), ledgerBalance: fixed(r.ledgerBalance),
        ledgerGold: new Prisma.Decimal(r.ledgerGold).toFixed(6), goldBalance: new Prisma.Decimal(r.goldBalance).toFixed(6), matches: r.matches,
      })),
      discrepancies: Number(counts[0]?.discrepancies ?? 0),
      meta: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
    };
  }

  /** Tenant (or branch) totals: payments vs ledger vs enrollment caches, and family captures vs contributions vs family ledger. */
  async summary(actor: StaffActor, q: { branchId?: string }) {
    const tenantId = actor.tenantId;
    const branchId = actor.branchId ?? q.branchId;
    const b = branchId ? { branchId } : {};
    const group: Prisma.FamilyGroupWhereInput = { tenantId, ...b };
    const [applied, unapplied, credits, refunds, debits, enrollments, captures, contributions, familyLedger, families, familyAttention] = await Promise.all([
      this.prisma.payment.aggregate({ where: { tenantId, ...b, status: 'SUCCESS', requiresAttention: false }, _sum: { amount: true }, _count: true }),
      this.prisma.payment.aggregate({ where: { tenantId, ...b, status: 'SUCCESS', requiresAttention: true }, _sum: { amount: true }, _count: true }),
      this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), direction: 'CREDIT' }, _sum: { amount: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), type: 'REFUND' }, _sum: { amount: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), direction: 'DEBIT' }, _sum: { amount: true } }),
      this.prisma.enrollment.aggregate({ where: { tenantId, ...b }, _sum: { totalPaid: true, ledgerBalance: true } }),
      this.prisma.familyCapture.aggregate({ where: { applied: true, payment: { group } }, _sum: { amount: true } }),
      this.prisma.familyContribution.aggregate({ where: { group }, _sum: { amount: true } }),
      this.prisma.familyLedgerEntry.aggregate({ where: { group }, _sum: { amount: true } }),
      this.prisma.familyGroup.aggregate({ where: group, _sum: { balance: true } }),
      this.prisma.familyCapture.count({ where: { requiresAttention: true, payment: { group }, OR: [{ refund: null }, { refund: { status: { not: 'PROCESSED' } } }] } }),
    ]);
    const [goldCredits, goldDebits] = await Promise.all([
      this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), direction: 'CREDIT' }, _sum: { goldWeight: true } }),
      this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), direction: 'DEBIT' }, _sum: { goldWeight: true } }),
    ]);
    const enrollmentGold = await this.prisma.enrollment.aggregate({ where: { tenantId, ...b }, _sum: { goldBalance: true } });
    const ledgerGold = D(goldCredits._sum.goldWeight).minus(D(goldDebits._sum.goldWeight));
    const installmentCredits = await this.prisma.ledgerEntry.aggregate({ where: { tenantId, ...(branchId && { enrollment: { branchId } }), type: 'INSTALLMENT_PAYMENT' }, _sum: { amount: true } });
    const ledgerContributions = D(installmentCredits._sum.amount).minus(D(refunds._sum.amount));
    const ledgerNet = D(credits._sum.amount).minus(D(debits._sum.amount));
    const individual = {
      paymentTotal: fixed(applied._sum.amount),
      ledgerContributions: fixed(ledgerContributions),
      enrollmentTotalPaid: fixed(enrollments._sum.totalPaid),
      ledgerNet: fixed(ledgerNet),
      enrollmentLedgerBalance: fixed(enrollments._sum.ledgerBalance),
      unappliedReceipts: { count: unapplied._count, amount: fixed(unapplied._sum.amount) },
      ledgerGold: ledgerGold.toFixed(6),
      enrollmentGold: D(enrollmentGold._sum.goldBalance).toFixed(6),
      matches: D(applied._sum.amount).eq(ledgerContributions) && ledgerContributions.eq(D(enrollments._sum.totalPaid)) && ledgerNet.eq(D(enrollments._sum.ledgerBalance)) && ledgerGold.eq(D(enrollmentGold._sum.goldBalance)),
    };
    const family = {
      captureTotal: fixed(captures._sum.amount),
      contributionTotal: fixed(contributions._sum.amount),
      ledgerTotal: fixed(familyLedger._sum.amount),
      cachedBalance: fixed(families._sum.balance),
      capturesNeedingReview: familyAttention,
      matches: D(captures._sum.amount).eq(D(contributions._sum.amount)) && D(familyLedger._sum.amount).eq(D(families._sum.balance)),
    };
    return { individual, family, generatedAt: new Date() };
  }
}
