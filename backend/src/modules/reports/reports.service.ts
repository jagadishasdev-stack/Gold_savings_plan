import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { StaffActor } from '../../common/context/actor';
import { paginate } from '../../common/dto/pagination.dto';
import { businessToday, toDateOnly } from '../../common/utils/dates';
import { toCsv } from '../../common/utils/csv';
import { ReportQueryDto, REPORT_TYPES, ReportType } from './report.dto';
import { ReportDef, savingsReports } from './savings-reports';

type Row = Record<string, unknown>;

const EXPORT_LIMIT = 50_000;

@Injectable()
export class ReportsService {
  private readonly tz: string;
  private readonly reports: Record<ReportType, ReportDef>;

  constructor(private readonly prisma: PrismaService, @Inject(APP_CONFIG) config: AppConfig) {
    this.tz = config.businessTimeZone;
    this.reports = this.buildReports();
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private range(q: { from?: string; to?: string }) {
    return {
      from: q.from ? new Date(`${q.from.slice(0, 10)}T00:00:00+05:30`) : undefined,
      to: q.to ? new Date(`${q.to.slice(0, 10)}T23:59:59.999+05:30`) : undefined,
    };
  }

  private dateFilter(q: { from?: string; to?: string }) {
    const { from, to } = this.range(q);
    return from || to ? { ...(from && { gte: from }), ...(to && { lte: to }) } : undefined;
  }

  private branchOf(actor: StaffActor, q: ReportQueryDto) {
    return actor.branchId ?? q.branchId;
  }

  // ─── Dashboard ───────────────────────────────────────────────────────────

  async dashboard(actor: StaffActor) {
    const tenantId = actor.tenantId;
    const branch = actor.branchId;
    const today = businessToday();
    const dayStart = new Date(`${toDateOnly(today)}T00:00:00+05:30`);
    const monthStart = new Date(`${toDateOnly(today).slice(0, 7)}-01T00:00:00+05:30`);
    const b = branch ? { branchId: branch } : {};
    const paySql = branch ? Prisma.sql`AND p.branch_id = ${branch}::uuid` : Prisma.empty;
    const tz = this.tz;

    const [customers, activeSchemes, activeEnrollments, todayAgg, monthAgg, overdue, pendingPayments, pendingRedemptions, balance, attention, daily, monthly, schemePerf, growth] =
      await Promise.all([
        this.prisma.customer.count({ where: { tenantId, ...b, status: { not: 'DELETED' } } }),
        this.prisma.scheme.count({ where: { tenantId, status: 'ACTIVE', deletedAt: null } }),
        this.prisma.enrollment.count({ where: { tenantId, ...b, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } } }),
        this.prisma.payment.aggregate({ where: { tenantId, ...b, status: 'SUCCESS', paidAt: { gte: dayStart } }, _sum: { amount: true }, _count: true }),
        this.prisma.payment.aggregate({ where: { tenantId, ...b, status: 'SUCCESS', paidAt: { gte: monthStart } }, _sum: { amount: true }, _count: true }),
        this.prisma.installment.aggregate({
          where: { tenantId, status: { in: ['PENDING', 'PROCESSING'] }, dueDate: { lt: today }, enrollment: { status: { in: ['ACTIVE', 'PENDING_PAYMENT'] }, ...b } },
          _sum: { amount: true },
          _count: true,
        }),
        this.prisma.payment.count({ where: { tenantId, ...b, status: { in: ['INITIATED', 'PENDING'] } } }),
        this.prisma.redemptionRequest.count({ where: { tenantId, ...b, status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } } }),
        this.prisma.enrollment.aggregate({ where: { tenantId, ...b, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED', 'PENDING_PAYMENT'] } }, _sum: { ledgerBalance: true } }),
        this.prisma.payment.count({ where: { tenantId, ...b, requiresAttention: true } }),
        this.prisma.$queryRaw<{ day: Date; amount: Prisma.Decimal; count: bigint }[]>`
          SELECT d.day::date AS day, COALESCE(SUM(p.amount), 0) AS amount, COUNT(p.id) AS count
            FROM generate_series((now() AT TIME ZONE ${tz})::date - 29, (now() AT TIME ZONE ${tz})::date, interval '1 day') AS d(day)
            LEFT JOIN payments p ON p.tenant_id = ${tenantId}::uuid AND p.status = 'SUCCESS' ${paySql}
                  AND (p.paid_at AT TIME ZONE ${tz})::date = d.day::date
           GROUP BY d.day ORDER BY d.day`,
        this.prisma.$queryRaw<{ month: Date; amount: Prisma.Decimal; count: bigint }[]>`
          SELECT m.month::date AS month, COALESCE(SUM(p.amount), 0) AS amount, COUNT(p.id) AS count
            FROM generate_series(date_trunc('month', now() AT TIME ZONE ${tz}) - interval '11 months', date_trunc('month', now() AT TIME ZONE ${tz}), interval '1 month') AS m(month)
            LEFT JOIN payments p ON p.tenant_id = ${tenantId}::uuid AND p.status = 'SUCCESS' ${paySql}
                  AND date_trunc('month', p.paid_at AT TIME ZONE ${tz}) = m.month
           GROUP BY m.month ORDER BY m.month`,
        this.prisma.$queryRaw<{ schemeId: string; name: string; enrollments: bigint; active: bigint; collected: Prisma.Decimal }[]>`
          SELECT s.id AS "schemeId", s.name,
                 COUNT(DISTINCT e.id) FILTER (WHERE e.status <> 'CANCELLED') AS enrollments,
                 COUNT(DISTINCT e.id) FILTER (WHERE e.status IN ('ACTIVE','COMPLETED','MATURED')) AS active,
                 COALESCE(SUM(e.total_paid) FILTER (WHERE e.status <> 'CANCELLED'), 0) AS collected
            FROM schemes s
            LEFT JOIN enrollments e ON e.scheme_id = s.id ${branch ? Prisma.sql`AND e.branch_id = ${branch}::uuid` : Prisma.empty}
           WHERE s.tenant_id = ${tenantId}::uuid AND s.deleted_at IS NULL AND s.status <> 'DRAFT'
           GROUP BY s.id, s.name ORDER BY collected DESC`,
        this.prisma.$queryRaw<{ month: Date; newCustomers: bigint; total: bigint }[]>`
          WITH months AS (
            SELECT generate_series(date_trunc('month', now() AT TIME ZONE ${tz}) - interval '11 months', date_trunc('month', now() AT TIME ZONE ${tz}), interval '1 month') AS month
          )
          SELECT m.month::date AS month,
                 (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = ${tenantId}::uuid ${branch ? Prisma.sql`AND c.branch_id = ${branch}::uuid` : Prisma.empty}
                     AND date_trunc('month', c.created_at AT TIME ZONE ${tz}) = m.month) AS "newCustomers",
                 (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = ${tenantId}::uuid ${branch ? Prisma.sql`AND c.branch_id = ${branch}::uuid` : Prisma.empty}
                     AND c.created_at AT TIME ZONE ${tz} < m.month + interval '1 month') AS total
            FROM months m ORDER BY m.month`,
      ]);

    return {
      kpis: {
        totalCustomers: customers,
        activeSchemes,
        activeEnrollments,
        todayCollections: { amount: todayAgg._sum.amount ?? new Prisma.Decimal(0), count: todayAgg._count },
        monthlyCollections: { amount: monthAgg._sum.amount ?? new Prisma.Decimal(0), count: monthAgg._count },
        overdueInstallments: { amount: overdue._sum.amount ?? new Prisma.Decimal(0), count: overdue._count },
        pendingPayments,
        pendingRedemptions,
        savingsHeld: balance._sum.ledgerBalance ?? new Prisma.Decimal(0),
        paymentsNeedingAttention: attention,
      },
      charts: {
        dailyCollections: daily.map((d) => ({ date: toDateOnly(d.day), amount: new Prisma.Decimal(d.amount), count: Number(d.count) })),
        monthlyCollections: monthly.map((m) => ({ month: toDateOnly(m.month).slice(0, 7), amount: new Prisma.Decimal(m.amount), count: Number(m.count) })),
        schemePerformance: schemePerf.map((s) => ({ ...s, enrollments: Number(s.enrollments), active: Number(s.active), collected: new Prisma.Decimal(s.collected) })),
        customerGrowth: growth.map((g) => ({ month: toDateOnly(g.month).slice(0, 7), newCustomers: Number(g.newCustomers), total: Number(g.total) })),
      },
    };
  }

  // ─── Tabular reports ─────────────────────────────────────────────────────

  async run(actor: StaffActor, type: string, q: ReportQueryDto) {
    const def = this.def(type, actor);
    const { rows, total } = await def.fetch(actor, q, { skip: (q.page - 1) * q.limit, take: q.limit });
    return { title: def.title, columns: def.columns, ...paginate(rows, total, q) };
  }

  async exportCsv(actor: StaffActor, type: string, q: ReportQueryDto) {
    const def = this.def(type, actor);
    const { rows } = await def.fetch(actor, q, { skip: 0, take: EXPORT_LIMIT });
    const csv = toCsv(
      def.columns.map((c) => c.label),
      rows.map((r) => def.columns.map((c) => r[c.key] as unknown)),
    );
    return { csv, filename: `${type}-report-${toDateOnly(new Date())}.csv` };
  }

  /** Full (unpaginated, capped) report for background exports. */
  async table(actor: StaffActor, type: string, q: ReportQueryDto, limit = EXPORT_LIMIT) {
    const def = this.def(type, actor);
    const { rows } = await def.fetch(actor, q, { skip: 0, take: limit });
    return { title: def.title, headers: def.columns.map((c) => c.label), rows: rows.map((r) => def.columns.map((c) => r[c.key] as unknown)) };
  }

  private def(type: string, actor: StaffActor): ReportDef {
    if (!(REPORT_TYPES as readonly string[]).includes(type)) throw AppException.notFound('Report');
    const def = this.reports[type as ReportType];
    if (def.permissions?.some((p) => !actor.permissions.includes(p))) throw AppException.forbidden();
    return def;
  }

  /** Report types this staff member may run (reports.read plus any report-specific permission). */
  available(actor: StaffActor) {
    return REPORT_TYPES.filter((t) => !this.reports[t].permissions?.some((p) => !actor.permissions.includes(p)));
  }

  private buildReports(): Record<ReportType, ReportDef> {
    const prisma = this.prisma;
    const tz = () => this.tz;
    return {
      ...savingsReports({ prisma, tz: this.tz, range: (q) => this.range(q), dateFilter: (q) => this.dateFilter(q), branchOf: (a, q) => this.branchOf(a, q) }),
      customers: {
        title: 'Customer report',
        columns: [
          { key: 'customerCode', label: 'Code' }, { key: 'fullName', label: 'Name' }, { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' },
          { key: 'pincode', label: 'PIN code' }, { key: 'branch', label: 'Branch' }, { key: 'status', label: 'Status' }, { key: 'joinedOn', label: 'Joined' },
          { key: 'activePlans', label: 'Active plans' }, { key: 'balance', label: 'Savings balance' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.CustomerWhereInput = {
            tenantId: actor.tenantId, status: { not: 'DELETED' }, ...(branchId && { branchId }), ...(this.dateFilter(q) && { createdAt: this.dateFilter(q) }),
            ...(q.schemeId && { enrollments: { some: { schemeId: q.schemeId } } }),
            ...(q.search && { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { mobile: { contains: q.search } }, { customerCode: { contains: q.search.toUpperCase() } }] }),
          };
          const [rows, total] = await prisma.$transaction([
            prisma.customer.findMany({
              where, orderBy: { createdAt: 'desc' }, ...page,
              include: { branch: { select: { name: true } }, enrollments: { where: { status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } }, select: { ledgerBalance: true } } },
            }),
            prisma.customer.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((c) => ({
              customerCode: c.customerCode, fullName: c.fullName, mobile: c.mobile, email: c.email, pincode: c.pincode, branch: c.branch?.name ?? '',
              status: c.status, joinedOn: toDateOnly(c.createdAt), activePlans: c.enrollments.length,
              balance: c.enrollments.reduce((s, e) => s.plus(e.ledgerBalance), new Prisma.Decimal(0)).toFixed(2),
            })),
          };
        },
      },

      collections: {
        title: 'Collection report',
        columns: [
          { key: 'date', label: 'Date' }, { key: 'branch', label: 'Branch' }, { key: 'scheme', label: 'Scheme' }, { key: 'channel', label: 'Channel' },
          { key: 'payments', label: 'Payments' }, { key: 'amount', label: 'Amount' },
        ],
        fetch: async (actor, q, page) => {
          const { from, to } = this.range(q);
          const branchId = this.branchOf(actor, q);
          const conds = [
            Prisma.sql`p.tenant_id = ${actor.tenantId}::uuid`, Prisma.sql`p.status = 'SUCCESS'`,
            ...(from ? [Prisma.sql`p.paid_at >= ${from}`] : []), ...(to ? [Prisma.sql`p.paid_at <= ${to}`] : []),
            ...(branchId ? [Prisma.sql`p.branch_id = ${branchId}::uuid`] : []), ...(q.schemeId ? [Prisma.sql`e.scheme_id = ${q.schemeId}::uuid`] : []),
            ...(q.method ? [Prisma.sql`p.method = ${q.method}::"PaymentMethod"`] : []),
          ];
          const base = Prisma.sql`
            SELECT (p.paid_at AT TIME ZONE ${tz()})::date AS date, COALESCE(b.name, '—') AS branch, s.name AS scheme, p.channel::text AS channel,
                   COUNT(*)::int AS payments, SUM(p.amount) AS amount
              FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN schemes s ON s.id = e.scheme_id LEFT JOIN branches b ON b.id = p.branch_id
             WHERE ${Prisma.join(conds, ' AND ')}
             GROUP BY 1, 2, 3, 4`;
          const [rows, count] = await Promise.all([
            prisma.$queryRaw<Row[]>`SELECT * FROM (${base}) r ORDER BY date DESC, branch, scheme LIMIT ${page.take} OFFSET ${page.skip}`,
            prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM (${base}) r`,
          ]);
          return { total: Number(count[0].n), rows: rows.map((r) => ({ ...r, date: toDateOnly(r.date as Date), amount: new Prisma.Decimal(r.amount as any).toFixed(2) })) };
        },
      },

      schemes: {
        title: 'Scheme report',
        columns: [
          { key: 'name', label: 'Scheme' }, { key: 'code', label: 'Code' }, { key: 'status', label: 'Status' }, { key: 'enrollments', label: 'Enrollments' },
          { key: 'active', label: 'Active' }, { key: 'matured', label: 'Matured' }, { key: 'redeemed', label: 'Redeemed' }, { key: 'collected', label: 'Collected' },
          { key: 'balance', label: 'Balance held' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.SchemeWhereInput = {
            tenantId: actor.tenantId, deletedAt: null, ...(q.schemeId && { id: q.schemeId }),
            ...(q.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search.toUpperCase() } }] }),
          };
          const [schemes, total] = await prisma.$transaction([prisma.scheme.findMany({ where, orderBy: { sortOrder: 'asc' }, ...page }), prisma.scheme.count({ where })]);
          const stats = await prisma.enrollment.groupBy({
            by: ['schemeId', 'status'],
            where: { tenantId: actor.tenantId, schemeId: { in: schemes.map((s) => s.id) }, ...(branchId && { branchId }), ...(this.dateFilter(q) && { createdAt: this.dateFilter(q) }) },
            _count: { _all: true },
            _sum: { totalPaid: true, ledgerBalance: true },
          });
          return {
            total,
            rows: schemes.map((s) => {
              const mine = stats.filter((x) => x.schemeId === s.id && x.status !== 'CANCELLED');
              const count = (st: string[]) => mine.filter((x) => st.includes(x.status)).reduce((n, x) => n + x._count._all, 0);
              return {
                name: s.name, code: s.code, status: s.status, enrollments: count(['PENDING_PAYMENT', 'ACTIVE', 'COMPLETED', 'MATURED', 'REDEEMED']),
                active: count(['ACTIVE', 'COMPLETED']), matured: count(['MATURED']), redeemed: count(['REDEEMED']),
                collected: mine.reduce((d, x) => d.plus(x._sum.totalPaid ?? 0), new Prisma.Decimal(0)).toFixed(2),
                balance: mine.reduce((d, x) => d.plus(x._sum.ledgerBalance ?? 0), new Prisma.Decimal(0)).toFixed(2),
              };
            }),
          };
        },
      },

      installments: this.installmentReport('Installment report', false),
      'pending-payments': this.installmentReport('Pending payment report', true),

      payments: {
        title: 'Payment report',
        columns: [
          { key: 'date', label: 'Date' }, { key: 'receipt', label: 'Receipt' }, { key: 'customer', label: 'Customer' }, { key: 'mobile', label: 'Mobile' },
          { key: 'scheme', label: 'Scheme' }, { key: 'installment', label: 'Installment' }, { key: 'amount', label: 'Amount' }, { key: 'method', label: 'Method' },
          { key: 'channel', label: 'Channel' }, { key: 'status', label: 'Status' }, { key: 'branch', label: 'Branch' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.PaymentWhereInput = {
            tenantId: actor.tenantId, ...(branchId && { branchId }), ...(this.dateFilter(q) && { createdAt: this.dateFilter(q) }),
            ...(q.schemeId && { enrollment: { schemeId: q.schemeId } }), ...(q.status && { status: q.status as any }), ...(q.method && { method: q.method }),
            ...(q.search && { OR: [{ receiptNumber: { contains: q.search.toUpperCase() } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } }] }),
          };
          const [rows, total] = await prisma.$transaction([
            prisma.payment.findMany({
              where, orderBy: { createdAt: 'desc' }, ...page,
              include: { customer: { select: { fullName: true, mobile: true } }, enrollment: { select: { scheme: { select: { name: true } } } }, installment: { select: { sequence: true } }, branch: { select: { name: true } } },
            }),
            prisma.payment.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((p) => ({
              date: (p.paidAt ?? p.createdAt).toISOString(), receipt: p.receiptNumber ?? '', customer: p.customer.fullName, mobile: p.customer.mobile,
              scheme: p.enrollment.scheme.name, installment: p.installment.sequence, amount: p.amount.toFixed(2), method: p.method ?? '', channel: p.channel,
              status: p.status, branch: p.branch?.name ?? '',
            })),
          };
        },
      },

      redemptions: {
        title: 'Redemption report',
        columns: [
          { key: 'requestNumber', label: 'Request' }, { key: 'customer', label: 'Customer' }, { key: 'enrollment', label: 'Enrollment' }, { key: 'scheme', label: 'Scheme' },
          { key: 'status', label: 'Status' }, { key: 'eligibleAmount', label: 'Eligible amount' }, { key: 'benefitAmount', label: 'Benefit' },
          { key: 'premature', label: 'Premature' }, { key: 'requestedAt', label: 'Requested' }, { key: 'completedAt', label: 'Completed' }, { key: 'invoice', label: 'Invoice' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.RedemptionRequestWhereInput = {
            tenantId: actor.tenantId, ...(branchId && { branchId }), ...(this.dateFilter(q) && { createdAt: this.dateFilter(q) }),
            ...(q.schemeId && { enrollment: { schemeId: q.schemeId } }), ...(q.status && { status: q.status as any }),
            ...(q.search && { OR: [{ requestNumber: { contains: q.search.toUpperCase() } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }] }),
          };
          const [rows, total] = await prisma.$transaction([
            prisma.redemptionRequest.findMany({ where, orderBy: { createdAt: 'desc' }, ...page, include: { customer: { select: { fullName: true } }, enrollment: { select: { enrollmentNumber: true, scheme: { select: { name: true } } } } } }),
            prisma.redemptionRequest.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((r) => ({
              requestNumber: r.requestNumber, customer: r.customer.fullName, enrollment: r.enrollment.enrollmentNumber, scheme: r.enrollment.scheme.name, status: r.status,
              eligibleAmount: r.eligibleAmount.toFixed(2), benefitAmount: r.benefitAmount.toFixed(2), premature: r.isPremature ? 'Yes' : 'No',
              requestedAt: r.createdAt.toISOString(), completedAt: r.completedAt?.toISOString() ?? '', invoice: r.invoiceReference ?? '',
            })),
          };
        },
      },

      branches: {
        title: 'Branch report',
        columns: [
          { key: 'name', label: 'Branch' }, { key: 'code', label: 'Code' }, { key: 'city', label: 'City' }, { key: 'customers', label: 'Customers' },
          { key: 'activeEnrollments', label: 'Active enrollments' }, { key: 'collections', label: 'Collections (period)' }, { key: 'balance', label: 'Balance held' },
        ],
        fetch: async (actor, q, page) => {
          const where: Prisma.BranchWhereInput = { tenantId: actor.tenantId, deletedAt: null, ...(actor.branchId && { id: actor.branchId }), ...(q.branchId && !actor.branchId && { id: q.branchId }) };
          const [branches, total] = await prisma.$transaction([prisma.branch.findMany({ where, orderBy: { name: 'asc' }, ...page }), prisma.branch.count({ where })]);
          const rows = await Promise.all(
            branches.map(async (b) => {
              const [customers, enr, coll] = await Promise.all([
                prisma.customer.count({ where: { branchId: b.id, status: { not: 'DELETED' } } }),
                prisma.enrollment.aggregate({ where: { branchId: b.id, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } }, _count: true, _sum: { ledgerBalance: true } }),
                prisma.payment.aggregate({ where: { branchId: b.id, status: 'SUCCESS', ...(this.dateFilter(q) && { paidAt: this.dateFilter(q) }) }, _sum: { amount: true } }),
              ]);
              return {
                name: b.name, code: b.code, city: b.city, customers, activeEnrollments: enr._count,
                collections: (coll._sum.amount ?? new Prisma.Decimal(0)).toFixed(2), balance: (enr._sum.ledgerBalance ?? new Prisma.Decimal(0)).toFixed(2),
              };
            }),
          );
          return { total, rows };
        },
      },

      'gold-rates': {
        title: 'Gold rate history',
        columns: [
          { key: 'effectiveFrom', label: 'Effective from' }, { key: 'purity', label: 'Purity' }, { key: 'ratePerGram', label: 'Rate / gram' },
          { key: 'source', label: 'Source' }, { key: 'createdBy', label: 'Created by' }, { key: 'createdAt', label: 'Recorded at' }, { key: 'superseded', label: 'Superseded' },
        ],
        fetch: async (actor, q, page) => {
          const where: Prisma.GoldRateWhereInput = { tenantId: actor.tenantId, ...(this.dateFilter(q) && { effectiveFrom: this.dateFilter(q) }) };
          const [rows, total] = await prisma.$transaction([
            prisma.goldRate.findMany({ where, orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }], ...page, include: { createdBy: { select: { name: true } }, supersededBy: { select: { id: true } } } }),
            prisma.goldRate.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((r) => ({
              effectiveFrom: r.effectiveFrom.toISOString(), purity: r.purity.replace('K', '') + 'K', ratePerGram: r.ratePerGram.toFixed(2), source: r.source,
              createdBy: r.createdBy?.name ?? 'System', createdAt: r.createdAt.toISOString(), superseded: r.supersededBy ? 'Yes' : 'No',
            })),
          };
        },
      },

      audit: {
        title: 'Audit report',
        columns: [
          { key: 'createdAt', label: 'Time' }, { key: 'actor', label: 'Actor' }, { key: 'actorType', label: 'Actor type' }, { key: 'action', label: 'Action' },
          { key: 'entityType', label: 'Entity' }, { key: 'entityId', label: 'Entity ID' }, { key: 'ip', label: 'IP' },
        ],
        fetch: async (actor, q, page) => {
          const where: Prisma.AuditLogWhereInput = {
            tenantId: actor.tenantId, ...(this.dateFilter(q) && { createdAt: this.dateFilter(q) }),
            ...(q.search && { OR: [{ action: { contains: q.search, mode: 'insensitive' } }, { actorName: { contains: q.search, mode: 'insensitive' } }, { entityType: { contains: q.search, mode: 'insensitive' } }] }),
          };
          const [rows, total] = await prisma.$transaction([prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...page }), prisma.auditLog.count({ where })]);
          return {
            total,
            rows: rows.map((a) => ({ createdAt: a.createdAt.toISOString(), actor: a.actorName ?? '', actorType: a.actorType, action: a.action, entityType: a.entityType, entityId: a.entityId ?? '', ip: a.ip ?? '' })),
          };
        },
      },

      orders: {
        title: 'Order report',
        columns: [
          { key: 'placedAt', label: 'Placed' }, { key: 'orderNumber', label: 'Order' }, { key: 'customer', label: 'Customer' }, { key: 'mobile', label: 'Mobile' },
          { key: 'items', label: 'Items' }, { key: 'quantity', label: 'Qty' }, { key: 'subtotal', label: 'Subtotal' }, { key: 'discount', label: 'Discount' },
          { key: 'total', label: 'Total' }, { key: 'fulfilment', label: 'Fulfilment' }, { key: 'status', label: 'Status' }, { key: 'paymentStatus', label: 'Payment' },
          { key: 'paymentMethod', label: 'Method' }, { key: 'branch', label: 'Branch' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.OrderWhereInput = {
            tenantId: actor.tenantId, ...(branchId && { branchId }), ...(this.dateFilter(q) && { placedAt: this.dateFilter(q) }),
            ...(q.status && { status: q.status as any }), ...(q.method && { paymentMethod: q.method }),
            ...(q.search && { OR: [{ orderNumber: { contains: q.search.toUpperCase() } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } }] }),
          };
          const [rows, total] = await prisma.$transaction([
            prisma.order.findMany({ where, orderBy: { placedAt: 'desc' }, ...page, include: { customer: { select: { fullName: true, mobile: true } }, branch: { select: { name: true } }, items: { select: { name: true, quantity: true } } } }),
            prisma.order.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((o) => ({
              placedAt: o.placedAt.toISOString(), orderNumber: o.orderNumber, customer: o.customer.fullName, mobile: o.customer.mobile,
              items: o.items.map((i) => i.name).join('; '), quantity: o.items.reduce((n, i) => n + i.quantity, 0), subtotal: o.subtotal.toFixed(2),
              discount: o.discountTotal.toFixed(2), total: o.total.toFixed(2), fulfilment: o.fulfilment, status: o.status, paymentStatus: o.paymentStatus,
              paymentMethod: o.paymentMethod ?? '', branch: o.branch?.name ?? '',
            })),
          };
        },
      },

      products: {
        title: 'Product report',
        columns: [
          { key: 'sku', label: 'SKU' }, { key: 'name', label: 'Product' }, { key: 'category', label: 'Category' }, { key: 'collection', label: 'Collection' },
          { key: 'metal', label: 'Metal' }, { key: 'purity', label: 'Purity' }, { key: 'netWeight', label: 'Net wt (g)' }, { key: 'pricing', label: 'Pricing' },
          { key: 'price', label: 'Price' }, { key: 'stock', label: 'Stock' }, { key: 'sold', label: 'Units sold' }, { key: 'revenue', label: 'Revenue' },
          { key: 'status', label: 'Status' }, { key: 'visible', label: 'Visible' },
        ],
        fetch: async (actor, q, page) => {
          const where: Prisma.ProductWhereInput = {
            tenantId: actor.tenantId, deletedAt: null, ...(q.status && { status: q.status as any }),
            ...(this.branchOf(actor, q) && { OR: [{ branchId: this.branchOf(actor, q) }, { branchId: null }] }),
            ...(q.search && { AND: [{ OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { sku: { contains: q.search.toUpperCase() } }] }] }),
          };
          const [rows, total] = await prisma.$transaction([
            prisma.product.findMany({ where, orderBy: { name: 'asc' }, ...page, include: { category: { select: { name: true } }, collection: { select: { name: true } }, inventory: { select: { quantity: true } } } }),
            prisma.product.count({ where }),
          ]);
          const sales = await prisma.orderItem.groupBy({
            by: ['productId'],
            where: { productId: { in: rows.map((r) => r.id) }, order: { status: { notIn: ['CANCELLED', 'RETURNED'] }, ...(this.dateFilter(q) && { placedAt: this.dateFilter(q) }) } },
            _sum: { quantity: true, lineTotal: true },
          });
          return {
            total,
            rows: rows.map((p) => {
              const s = sales.find((x) => x.productId === p.id);
              return {
                sku: p.sku, name: p.name, category: p.category?.name ?? '', collection: p.collection?.name ?? '', metal: p.metal, purity: p.purity ?? '',
                netWeight: p.netWeight?.toFixed(3) ?? '', pricing: p.pricingMode === 'RATE_LINKED' ? 'Rate-linked' : 'Fixed', price: p.finalPrice.toFixed(2),
                stock: p.inventory.reduce((n, i) => n + i.quantity, 0), sold: s?._sum.quantity ?? 0, revenue: (s?._sum.lineTotal ?? new Prisma.Decimal(0)).toFixed(2),
                status: p.status, visible: p.visible ? 'Yes' : 'No',
              };
            }),
          };
        },
      },

      inventory: {
        title: 'Inventory report',
        columns: [
          { key: 'sku', label: 'SKU' }, { key: 'product', label: 'Product' }, { key: 'variant', label: 'Variant' }, { key: 'quantity', label: 'In stock' },
          { key: 'threshold', label: 'Low-stock level' }, { key: 'state', label: 'State' }, { key: 'branch', label: 'Branch' }, { key: 'updatedAt', label: 'Last change' },
        ],
        fetch: async (actor, q, page) => {
          const branchId = this.branchOf(actor, q);
          const where: Prisma.InventoryWhereInput = {
            tenantId: actor.tenantId,
            product: {
              deletedAt: null, ...(branchId && { OR: [{ branchId }, { branchId: null }] }),
              ...(q.search && { AND: [{ OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { sku: { contains: q.search.toUpperCase() } }] }] }),
            },
          };
          const [rows, total] = await prisma.$transaction([
            prisma.inventory.findMany({ where, orderBy: [{ quantity: 'asc' }], ...page, include: { product: { select: { name: true, sku: true, branch: { select: { name: true } } } }, variant: { select: { name: true, sku: true } } } }),
            prisma.inventory.count({ where }),
          ]);
          return {
            total,
            rows: rows.map((i) => ({
              sku: i.variant?.sku ?? i.product.sku, product: i.product.name, variant: i.variant?.name ?? '', quantity: i.quantity, threshold: i.lowStockThreshold,
              state: i.quantity === 0 ? 'Out of stock' : i.quantity <= i.lowStockThreshold ? 'Low' : 'OK', branch: i.product.branch?.name ?? 'All branches', updatedAt: i.updatedAt.toISOString(),
            })),
          };
        },
      },
    };
  }

  private installmentReport(title: string, pendingOnly: boolean): ReportDef {
    return {
      title,
      columns: [
        { key: 'enrollment', label: 'Enrollment' }, { key: 'customer', label: 'Customer' }, { key: 'mobile', label: 'Mobile' }, { key: 'scheme', label: 'Scheme' },
        { key: 'sequence', label: 'Installment' }, { key: 'dueDate', label: 'Due date' }, { key: 'amount', label: 'Amount' }, { key: 'status', label: 'Status' },
        { key: 'daysOverdue', label: 'Days overdue' }, { key: 'paidAt', label: 'Paid at' }, { key: 'branch', label: 'Branch' },
      ],
      fetch: async (actor, q, page) => {
        const today = businessToday();
        const branchId = this.branchOf(actor, q);
        const due = q.from || q.to ? { ...(q.from && { gte: new Date(`${q.from.slice(0, 10)}T00:00:00Z`) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T00:00:00Z`) }) } : undefined;
        const where: Prisma.InstallmentWhereInput = {
          tenantId: actor.tenantId,
          enrollment: {
            status: { not: 'CANCELLED' }, ...(branchId && { branchId }), ...(q.schemeId && { schemeId: q.schemeId }),
            ...(q.search && { OR: [{ enrollmentNumber: { contains: q.search.toUpperCase() } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } }] }),
          },
          ...(pendingOnly ? { status: { in: ['PENDING', 'PROCESSING'] }, dueDate: due ?? { lte: today } } : due && { dueDate: due }),
          ...(!pendingOnly && q.status && { status: q.status as any }),
        };
        const [rows, total] = await this.prisma.$transaction([
          this.prisma.installment.findMany({
            where, orderBy: [{ dueDate: pendingOnly ? 'asc' : 'desc' }, { sequence: 'asc' }], skip: page.skip, take: page.take,
            include: { enrollment: { select: { enrollmentNumber: true, scheme: { select: { name: true } }, customer: { select: { fullName: true, mobile: true } }, branch: { select: { name: true } } } } },
          }),
          this.prisma.installment.count({ where }),
        ]);
        return {
          total,
          rows: rows.map((i) => ({
            enrollment: i.enrollment.enrollmentNumber, customer: i.enrollment.customer.fullName, mobile: i.enrollment.customer.mobile, scheme: i.enrollment.scheme.name,
            sequence: i.sequence, dueDate: toDateOnly(i.dueDate), amount: i.amount.toFixed(2), status: i.status,
            daysOverdue: i.status !== 'PAID' && i.dueDate < today ? Math.round((today.getTime() - i.dueDate.getTime()) / 86_400_000) : 0,
            paidAt: i.paidAt?.toISOString() ?? '', branch: i.enrollment.branch?.name ?? '',
          })),
        };
      },
    };
  }
}
