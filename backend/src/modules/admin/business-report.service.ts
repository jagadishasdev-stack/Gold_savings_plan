import { Inject, Injectable } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { businessToday, toDateOnly } from '../../common/utils/dates';
import { money, ZERO } from '../../common/utils/money';
import { PrismaService } from '../../prisma/prisma.service';
import { AppConfigService } from '../app-config/app-config.service';

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const IST = '+05:30';

export type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';
export type DailySummary = Awaited<ReturnType<BusinessReportService['summaryFor']>>;
export interface ReportFilters {
  from?: string;
  to?: string;
  branchId?: string;
  schemeId?: string;
  method?: PaymentMethod;
}

/**
 * Business summaries for the admin dashboard and the Daily / Weekly / Monthly /
 * Yearly reports. Every figure is computed in the database, in the business
 * time zone, and scoped to the staff member's branch when they have one.
 */
@Injectable()
export class BusinessReportService {
  private readonly tz: string;

  constructor(private readonly prisma: PrismaService, private readonly appConfig: AppConfigService, @Inject(APP_CONFIG) config: AppConfig) {
    this.tz = config.businessTimeZone;
  }

  /** Inclusive IST date range → UTC instants. Defaults to today. */
  range(q: { from?: string; to?: string }) {
    const today = toDateOnly(businessToday());
    const fromDay = (q.from ?? today).slice(0, 10);
    const toDay = (q.to ?? q.from ?? today).slice(0, 10);
    if (toDay < fromDay) throw new AppException('INVALID_DATES', 'The end date must be on or after the start date');
    const days = (Date.parse(toDay) - Date.parse(fromDay)) / 86_400_000 + 1;
    if (days > 3700) throw new AppException('RANGE_TOO_LARGE', 'Choose a range of at most 10 years');
    return { fromDay, toDay, from: new Date(`${fromDay}T00:00:00${IST}`), to: new Date(`${toDay}T23:59:59.999${IST}`), days };
  }

  private branch(actor: StaffActor, q: ReportFilters) {
    return actor.branchId ?? q.branchId;
  }

  // ─── Daily business summary ──────────────────────────────────────────────

  summary(actor: StaffActor, q: ReportFilters) {
    return this.summaryFor(actor.tenantId, this.branch(actor, q), q);
  }

  /** Tenant-wide when branchId is undefined; used directly by the end-of-day snapshot job. */
  async summaryFor(tenantId: string, branchId: string | undefined, q: ReportFilters) {
    const { from, to, fromDay, toDay } = this.range(q);
    const b = branchId ? { branchId } : {};
    const scheme = q.schemeId ? { enrollment: { schemeId: q.schemeId } } : {};
    const method = q.method ? { method: q.method } : {};
    const within = { gte: from, lte: to };
    const dueWithin = { gte: new Date(`${fromDay}T00:00:00Z`), lte: new Date(`${toDay}T00:00:00Z`) };

    const [
      newCustomers, newEnrollments, installmentsDue, installmentsCollected, collected, failed, pending, refunds,
      redemptionsRequested, redemptionsCompleted, orders, cancelledOrders, byMethod, byChannel, byBranch,
    ] = await Promise.all([
      this.prisma.customer.count({ where: { tenantId, ...b, createdAt: within } }),
      this.prisma.enrollment.count({ where: { tenantId, ...b, createdAt: within, ...(q.schemeId && { schemeId: q.schemeId }) } }),
      this.prisma.installment.aggregate({
        where: { tenantId, dueDate: dueWithin, status: { not: 'CANCELLED' }, enrollment: { status: { not: 'CANCELLED' }, ...b, ...(q.schemeId && { schemeId: q.schemeId }) } },
        _count: true, _sum: { amount: true },
      }),
      this.prisma.installment.count({ where: { tenantId, status: 'PAID', paidAt: within, enrollment: { ...b, ...(q.schemeId && { schemeId: q.schemeId }) } } }),
      // Money collected in the period, including payments refunded later (refunds are reported separately)
      this.prisma.payment.aggregate({ where: { tenantId, ...b, ...scheme, ...method, status: { in: ['SUCCESS', 'REFUNDED'] }, paidAt: within }, _count: true, _sum: { amount: true } }),
      this.prisma.payment.aggregate({ where: { tenantId, ...b, ...scheme, ...method, status: 'FAILED', createdAt: within }, _count: true, _sum: { amount: true } }),
      this.prisma.payment.aggregate({ where: { tenantId, ...b, ...scheme, ...method, status: { in: ['INITIATED', 'PENDING'] }, createdAt: within }, _count: true, _sum: { amount: true } }),
      this.prisma.paymentTransaction.aggregate({
        where: { type: 'REFUND', status: 'SUCCESS', processedAt: within, payment: { tenantId, ...b, ...scheme, ...method } },
        _count: true, _sum: { amount: true },
      }),
      this.prisma.redemptionRequest.count({ where: { tenantId, ...b, createdAt: within, ...scheme } }),
      this.prisma.redemptionRequest.aggregate({ where: { tenantId, ...b, status: 'COMPLETED', completedAt: within, ...scheme }, _count: true, _sum: { eligibleAmount: true } }),
      this.prisma.order.aggregate({ where: { tenantId, ...b, placedAt: within, status: { notIn: ['CANCELLED'] } }, _count: true, _sum: { total: true } }),
      this.prisma.orderStatusHistory.count({ where: { toStatus: 'CANCELLED', createdAt: within, order: { tenantId, ...b } } }),
      this.prisma.payment.groupBy({ by: ['method'], where: { tenantId, ...b, ...scheme, ...method, status: { in: ['SUCCESS', 'REFUNDED'] }, paidAt: within }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.payment.groupBy({ by: ['channel'], where: { tenantId, ...b, ...scheme, ...method, status: { in: ['SUCCESS', 'REFUNDED'] }, paidAt: within }, _count: { _all: true }, _sum: { amount: true } }),
      this.prisma.payment.groupBy({ by: ['branchId'], where: { tenantId, ...b, ...scheme, ...method, status: { in: ['SUCCESS', 'REFUNDED'] }, paidAt: within }, _count: { _all: true }, _sum: { amount: true } }),
    ]);
    const family = await this.familySummary(tenantId, branchId, q, within);
    const branches = await this.prisma.branch.findMany({ where: { tenantId }, select: { id: true, name: true } });
    const branchName = new Map(branches.map((x) => [x.id, x.name]));
    const individual = money(D(collected._sum.amount));
    const gross = individual.plus(family.collection.amount);
    const refunded = money(D(refunds._sum.amount)).plus(family.refunds.amount);

    return {
      period: { from: fromDay, to: toDay },
      filters: { branchId: branchId ?? null, schemeId: q.schemeId ?? null, method: q.method ?? null },
      newCustomers,
      newEnrollments,
      installmentsDue: { count: installmentsDue._count, amount: money(D(installmentsDue._sum.amount)).toFixed(2) },
      installmentsCollected,
      successfulPayments: collected._count + family.collection.count,
      individualCollection: { count: collected._count, amount: individual.toFixed(2) },
      familyCollection: { count: family.collection.count, amount: family.collection.amount.toFixed(2) },
      totalCollection: gross.toFixed(2),
      failedPayments: { count: failed._count, amount: money(D(failed._sum.amount)).toFixed(2) },
      pendingPayments: { count: pending._count, amount: money(D(pending._sum.amount)).toFixed(2) },
      refunds: { count: refunds._count + family.refunds.count, amount: refunded.toFixed(2) },
      netCollection: gross.minus(refunded).toFixed(2),
      redemptions: { requested: redemptionsRequested, completed: redemptionsCompleted._count, completedAmount: money(D(redemptionsCompleted._sum.eligibleAmount)).toFixed(2) },
      ecommerceOrders: orders._count,
      ecommerceSales: money(D(orders._sum.total)).toFixed(2),
      cancelledOrders,
      family: {
        excludedByMethodFilter: !!q.method,
        groupsCreated: family.groupsCreated,
        membersJoined: family.membersJoined,
        contributions: family.collection.count,
        contributionAmount: family.collection.amount.toFixed(2),
        refunds: { count: family.refunds.count, amount: family.refunds.amount.toFixed(2) },
        rewardsEarned: family.rewardsEarned,
        rewardsFulfilled: family.rewardsFulfilled,
        redemptions: family.redemptions,
      },
      byMethod: byMethod.map((m) => ({ method: m.method ?? 'OTHER', count: m._count._all, amount: money(D(m._sum.amount)).toFixed(2) })).sort((a, b) => Number(b.amount) - Number(a.amount)),
      byChannel: byChannel.map((c) => ({ channel: c.channel, count: c._count._all, amount: money(D(c._sum.amount)).toFixed(2) })),
      byBranch: byBranch.map((x) => ({ branchId: x.branchId, branch: x.branchId ? branchName.get(x.branchId) ?? '—' : 'No branch', count: x._count._all, amount: money(D(x._sum.amount)).toFixed(2) })).sort((a, b) => Number(b.amount) - Number(a.amount)),
    };
  }

  /** Label/value rows used by the CSV, Excel and PDF versions of the daily report. */
  summaryRows(s: DailySummary): [string, string | number][] {
    return [
      ['Period', s.period.from === s.period.to ? s.period.from : `${s.period.from} to ${s.period.to}`],
      ['New customers', s.newCustomers],
      ['New scheme enrollments', s.newEnrollments],
      ['Family groups created', s.family.groupsCreated],
      ['Family members joined', s.family.membersJoined],
      ['Installments due', s.installmentsDue.count],
      ['Installments due (amount)', s.installmentsDue.amount],
      ['Installments collected', s.installmentsCollected],
      ['Successful payments', s.successfulPayments],
      ['Individual contributions', s.individualCollection.count],
      ['Individual collection', s.individualCollection.amount],
      ['Family contributions', s.familyCollection.count],
      ['Family collection', s.familyCollection.amount],
      ['Total collection', s.totalCollection],
      ['Failed payments', s.failedPayments.count],
      ['Pending payments', s.pendingPayments.count],
      ['Refunds', s.refunds.count],
      ['Refunded amount', s.refunds.amount],
      ['Net collection', s.netCollection],
      ['Redemption requests', s.redemptions.requested],
      ['Redemptions completed', s.redemptions.completed],
      ['Family redemptions requested', s.family.redemptions.requested],
      ['Family redemptions completed', s.family.redemptions.completed],
      ['Family rewards earned', s.family.rewardsEarned],
      ['Family rewards fulfilled', s.family.rewardsFulfilled],
      ['Ecommerce orders', s.ecommerceOrders],
      ['Ecommerce sales', s.ecommerceSales],
      ['Cancelled orders', s.cancelledOrders],
      ...s.byMethod.map((m): [string, string] => [`Collection · ${m.method.replace('_', ' ').toLowerCase()}`, m.amount]),
      ...s.byBranch.map((m): [string, string] => [`Collection · ${m.branch}`, m.amount]),
    ];
  }

  /** Family-savings activity in the window. Family payments carry no method, so a method filter excludes them. */
  private async familySummary(tenantId: string, branchId: string | undefined, q: ReportFilters, within: Prisma.DateTimeFilter) {
    const group: Prisma.FamilyGroupWhereInput = { tenantId, ...(branchId && { branchId }), ...(q.schemeId && { plan: { schemeId: q.schemeId } }) };
    const none = { count: 0, amount: ZERO };
    const [groupsCreated, membersJoined, contributions, refunds, rewardsEarned, rewardsFulfilled, redemptionsRequested, redemptionsCompleted] = await Promise.all([
      this.prisma.familyGroup.count({ where: { ...group, createdAt: within } }),
      this.prisma.familyMember.count({ where: { group, role: { not: 'OWNER' }, joinedAt: within } }),
      q.method ? null : this.prisma.familyContribution.aggregate({ where: { group, createdAt: within }, _count: true, _sum: { amount: true } }),
      q.method ? null : this.prisma.familyRefund.aggregate({ where: { status: 'PROCESSED', processedAt: within, capture: { payment: { group } } }, _count: true, _sum: { amount: true } }),
      this.prisma.familyReward.count({ where: { group, earnedAt: within } }),
      this.prisma.familyRewardFulfillment.count({ where: { status: 'FULFILLED', createdAt: within, reward: { group } } }),
      this.prisma.familyRedemption.count({ where: { group, createdAt: within } }),
      this.prisma.familyRedemption.count({ where: { group, status: 'COMPLETED', ledger: { createdAt: within } } }),
    ]);
    return {
      groupsCreated,
      membersJoined,
      collection: contributions ? { count: contributions._count, amount: money(D(contributions._sum.amount)) } : none,
      refunds: refunds ? { count: refunds._count, amount: money(D(refunds._sum.amount)) } : none,
      rewardsEarned,
      rewardsFulfilled,
      redemptions: { requested: redemptionsRequested, completed: redemptionsCompleted },
    };
  }

  // ─── Period comparison (daily / weekly / monthly / yearly) ──────────────

  async periodic(actor: StaffActor, period: Period, q: ReportFilters) {
    const { from, to, days } = this.range(q);
    const maxBuckets = { daily: 400, weekly: 260, monthly: 120, yearly: 20 }[period];
    const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[period];
    if ({ daily: days, weekly: days / 7, monthly: days / 30, yearly: days / 365 }[period] > maxBuckets) {
      throw new AppException('RANGE_TOO_LARGE', `Too many ${unit}s in this range; choose a shorter range or a longer period`);
    }
    const tenantId = actor.tenantId;
    const branchId = this.branch(actor, q);
    const tz = this.tz;
    const bucket = (col: Prisma.Sql) => Prisma.sql`date_trunc(${unit}, ${col} AT TIME ZONE ${tz})::date`;
    const br = (alias: string) => (branchId ? Prisma.sql`AND ${Prisma.raw(alias)}.branch_id = ${branchId}::uuid` : Prisma.empty);
    const sch = q.schemeId ? Prisma.sql`AND e.scheme_id = ${q.schemeId}::uuid` : Prisma.empty;
    const mth = q.method ? Prisma.sql`AND p.method = ${q.method}::"PaymentMethod"` : Prisma.empty;

    type Row = { bucket: Date; count: bigint; amount: Prisma.Decimal | null };
    const fsch = q.schemeId ? Prisma.sql`AND fp.scheme_id = ${q.schemeId}::uuid` : Prisma.empty;
    const [buckets, collections, customers, enrollments, orders, redemptions, failed, familyCollections, familyGroups] = await Promise.all([
      this.prisma.$queryRaw<{ bucket: Date }[]>`
        SELECT generate_series(date_trunc(${unit}, ${from} AT TIME ZONE ${tz}), date_trunc(${unit}, ${to} AT TIME ZONE ${tz}), ${`1 ${unit}`}::interval)::date AS bucket`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`p.paid_at`)} AS bucket, COUNT(*) AS count, SUM(p.amount) AS amount
          FROM payments p JOIN enrollments e ON e.id = p.enrollment_id
         WHERE p.tenant_id = ${tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') AND p.paid_at BETWEEN ${from} AND ${to} ${br('p')} ${sch} ${mth}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`c.created_at`)} AS bucket, COUNT(*) AS count, NULL::numeric AS amount
          FROM customers c WHERE c.tenant_id = ${tenantId}::uuid AND c.created_at BETWEEN ${from} AND ${to} ${br('c')}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`e.created_at`)} AS bucket, COUNT(*) AS count, SUM(e.total_contribution) AS amount
          FROM enrollments e WHERE e.tenant_id = ${tenantId}::uuid AND e.created_at BETWEEN ${from} AND ${to} ${br('e')} ${sch}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`o.placed_at`)} AS bucket, COUNT(*) AS count, SUM(o.total) AS amount
          FROM orders o WHERE o.tenant_id = ${tenantId}::uuid AND o.status <> 'CANCELLED' AND o.placed_at BETWEEN ${from} AND ${to} ${br('o')}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`r.created_at`)} AS bucket, COUNT(*) AS count, SUM(r.eligible_amount) AS amount
          FROM redemption_requests r JOIN enrollments e ON e.id = r.enrollment_id
         WHERE r.tenant_id = ${tenantId}::uuid AND r.created_at BETWEEN ${from} AND ${to} ${br('r')} ${sch}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`p.created_at`)} AS bucket, COUNT(*) AS count, SUM(p.amount) AS amount
          FROM payments p JOIN enrollments e ON e.id = p.enrollment_id
         WHERE p.tenant_id = ${tenantId}::uuid AND p.status = 'FAILED' AND p.created_at BETWEEN ${from} AND ${to} ${br('p')} ${sch} ${mth}
         GROUP BY 1`,
      // Family payments carry no method, so a method filter excludes them.
      q.method ? Promise.resolve([] as Row[]) : this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`c.created_at`)} AS bucket, COUNT(*) AS count, SUM(c.amount) AS amount
          FROM family_contributions c JOIN family_groups g ON g.id = c.group_id JOIN family_plans fp ON fp.id = g.plan_id
         WHERE g.tenant_id = ${tenantId}::uuid AND c.created_at BETWEEN ${from} AND ${to} ${br('g')} ${fsch}
         GROUP BY 1`,
      this.prisma.$queryRaw<Row[]>`
        SELECT ${bucket(Prisma.sql`g.created_at`)} AS bucket, COUNT(*) AS count, NULL::numeric AS amount
          FROM family_groups g JOIN family_plans fp ON fp.id = g.plan_id
         WHERE g.tenant_id = ${tenantId}::uuid AND g.created_at BETWEEN ${from} AND ${to} ${br('g')} ${fsch}
         GROUP BY 1`,
    ]);
    const key = (d: Date) => toDateOnly(d);
    const index = (rows: Row[]) => new Map(rows.map((r) => [key(r.bucket), r]));
    const [c, cu, en, or, re, fa, fc, fg] = [collections, customers, enrollments, orders, redemptions, failed, familyCollections, familyGroups].map(index);
    const rows = buckets.map(({ bucket }) => {
      const k = key(bucket);
      return {
        period: k,
        collections: { count: Number(c.get(k)?.count ?? 0), amount: money(D(c.get(k)?.amount)).toFixed(2) },
        failedPayments: Number(fa.get(k)?.count ?? 0),
        newCustomers: Number(cu.get(k)?.count ?? 0),
        enrollments: Number(en.get(k)?.count ?? 0),
        orders: { count: Number(or.get(k)?.count ?? 0), amount: money(D(or.get(k)?.amount)).toFixed(2) },
        redemptions: { count: Number(re.get(k)?.count ?? 0), amount: money(D(re.get(k)?.amount)).toFixed(2) },
        familyCollections: { count: Number(fc.get(k)?.count ?? 0), amount: money(D(fc.get(k)?.amount)).toFixed(2) },
        familyGroups: Number(fg.get(k)?.count ?? 0),
      };
    });
    const sum = (f: (r: (typeof rows)[number]) => string) => rows.reduce((s, r) => s.plus(f(r)), ZERO).toFixed(2);
    return {
      period,
      range: { from: this.range(q).fromDay, to: this.range(q).toDay },
      rows,
      totals: {
        collections: { count: rows.reduce((n, r) => n + r.collections.count, 0), amount: sum((r) => r.collections.amount) },
        failedPayments: rows.reduce((n, r) => n + r.failedPayments, 0),
        newCustomers: rows.reduce((n, r) => n + r.newCustomers, 0),
        enrollments: rows.reduce((n, r) => n + r.enrollments, 0),
        orders: { count: rows.reduce((n, r) => n + r.orders.count, 0), amount: sum((r) => r.orders.amount) },
        redemptions: { count: rows.reduce((n, r) => n + r.redemptions.count, 0), amount: sum((r) => r.redemptions.amount) },
        familyCollections: { count: rows.reduce((n, r) => n + r.familyCollections.count, 0), amount: sum((r) => r.familyCollections.amount) },
        familyGroups: rows.reduce((n, r) => n + r.familyGroups, 0),
      },
    };
  }

  // ─── Dashboard additions ─────────────────────────────────────────────────

  /** Collection series for the dashboard chart: today, yesterday, last 7 or 30 days (hourly for a single day). */
  async collectionSeries(actor: StaffActor, range: 'today' | 'yesterday' | '7d' | '30d') {
    const tenantId = actor.tenantId;
    const tz = this.tz;
    const br = actor.branchId ? Prisma.sql`AND p.branch_id = ${actor.branchId}::uuid` : Prisma.empty;
    const today = toDateOnly(businessToday());
    const shift = (n: number) => toDateOnly(new Date(Date.parse(today) - n * 86_400_000));
    if (range === 'today' || range === 'yesterday') {
      const day = range === 'today' ? today : shift(1);
      const rows = await this.prisma.$queryRaw<{ hour: number; count: bigint; amount: Prisma.Decimal }[]>`
        SELECT h.hour, COUNT(p.id) AS count, COALESCE(SUM(p.amount), 0) AS amount
          FROM generate_series(0, 23) AS h(hour)
          LEFT JOIN payments p ON p.tenant_id = ${tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') ${br}
               AND (p.paid_at AT TIME ZONE ${tz})::date = ${day}::date AND EXTRACT(HOUR FROM p.paid_at AT TIME ZONE ${tz}) = h.hour
         GROUP BY h.hour ORDER BY h.hour`;
      const points = rows.map((r) => ({ label: `${String(r.hour).padStart(2, '0')}:00`, date: day, count: Number(r.count), amount: money(D(r.amount)).toFixed(2) }));
      return { range, granularity: 'hour' as const, points, total: this.total(points) };
    }
    const n = range === '7d' ? 7 : 30;
    const rows = await this.prisma.$queryRaw<{ day: Date; count: bigint; amount: Prisma.Decimal }[]>`
      SELECT d.day::date AS day, COUNT(p.id) AS count, COALESCE(SUM(p.amount), 0) AS amount
        FROM generate_series(${shift(n - 1)}::date, ${today}::date, interval '1 day') AS d(day)
        LEFT JOIN payments p ON p.tenant_id = ${tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') ${br}
             AND (p.paid_at AT TIME ZONE ${tz})::date = d.day::date
       GROUP BY d.day ORDER BY d.day`;
    const points = rows.map((r) => ({ label: toDateOnly(r.day), date: toDateOnly(r.day), count: Number(r.count), amount: money(D(r.amount)).toFixed(2) }));
    return { range, granularity: 'day' as const, points, total: this.total(points) };
  }

  private total(points: { count: number; amount: string }[]) {
    return { count: points.reduce((n, p) => n + p.count, 0), amount: points.reduce((s, p) => s.plus(p.amount), ZERO).toFixed(2) };
  }

  /** The "control room" numbers that complement GET /admin/dashboard. Cheap enough to poll. */
  async overview(actor: StaffActor) {
    const tenantId = actor.tenantId;
    const b = actor.branchId ? { branchId: actor.branchId } : {};
    const { from } = this.range({});
    const monthStart = new Date(`${toDateOnly(businessToday()).slice(0, 7)}-01T00:00:00${IST}`);
    const now = new Date();
    const productScope: Prisma.ProductWhereInput = { tenantId, deletedAt: null, ...(actor.branchId && { OR: [{ branchId: actor.branchId }, { branchId: null }] }) };
    const [
      todayAgg, todayFailed, maturedSchemes, ordersTotal, ordersToday, ordersOpen, salesAll, salesMonth, activeProducts, outOfStock, lowStockRows,
      features, activeOffers, activeBanners, failedList, latestPayment,
    ] = await Promise.all([
      this.prisma.payment.aggregate({ where: { tenantId, ...b, status: { in: ['SUCCESS', 'REFUNDED'] }, paidAt: { gte: from } }, _sum: { amount: true }, _count: true }),
      this.prisma.payment.count({ where: { tenantId, ...b, status: 'FAILED', createdAt: { gte: from } } }),
      this.prisma.enrollment.count({ where: { tenantId, ...b, status: 'MATURED' } }),
      this.prisma.order.count({ where: { tenantId, ...b } }),
      this.prisma.order.count({ where: { tenantId, ...b, placedAt: { gte: from } } }),
      this.prisma.order.count({ where: { tenantId, ...b, status: { in: ['PLACED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'SHIPPED', 'RETURN_REQUESTED'] } } }),
      this.prisma.order.aggregate({ where: { tenantId, ...b, status: { notIn: ['CANCELLED', 'RETURNED'] } }, _sum: { total: true } }),
      this.prisma.order.aggregate({ where: { tenantId, ...b, status: { notIn: ['CANCELLED', 'RETURNED'] }, placedAt: { gte: monthStart } }, _sum: { total: true } }),
      this.prisma.product.count({ where: { ...productScope, status: 'ACTIVE', visible: true } }),
      this.prisma.product.count({ where: { ...productScope, status: 'OUT_OF_STOCK' } }),
      this.prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM inventory i JOIN products p ON p.id = i.product_id
         WHERE i.tenant_id = ${tenantId}::uuid AND p.deleted_at IS NULL AND p.status = 'ACTIVE' AND i.quantity > 0 AND i.quantity <= i.low_stock_threshold`,
      this.appConfig.adminFeatures(tenantId),
      this.prisma.offer.count({ where: { tenantId, deletedAt: null, status: 'ACTIVE', validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] } }),
      this.prisma.banner.count({ where: { tenantId, deletedAt: null, status: 'ACTIVE', AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] } }),
      this.prisma.payment.findMany({
        where: { tenantId, ...b, status: 'FAILED', createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } },
        include: { customer: { select: { id: true, fullName: true, customerCode: true } }, enrollment: { select: { scheme: { select: { name: true } } } } },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      this.prisma.payment.findFirst({ where: { tenantId, ...b, status: 'SUCCESS' }, orderBy: { paidAt: 'desc' }, select: { paidAt: true } }),
    ]);
    return {
      todayCollection: { amount: money(D(todayAgg._sum.amount)).toFixed(2), count: todayAgg._count },
      todayFailedPayments: todayFailed,
      maturedSchemes,
      orders: { total: ordersTotal, today: ordersToday, open: ordersOpen },
      ecommerceSales: { total: money(D(salesAll._sum.total)).toFixed(2), thisMonth: money(D(salesMonth._sum.total)).toFixed(2) },
      products: { active: activeProducts, outOfStock, lowStock: Number(lowStockRows[0]?.n ?? 0) },
      features: features.map((f) => ({ key: f.featureKey, name: f.featureName, visibility: f.visibility, overrides: f.overrides.length })),
      promotions: { activeOffers, activeBanners },
      recentFailedPayments: failedList.map((p) => ({ id: p.id, amount: p.amount, createdAt: p.createdAt, failureReason: p.failureReason, customer: p.customer, scheme: p.enrollment.scheme.name })),
      lastPaymentAt: latestPayment?.paidAt ?? null,
      family: await this.familyOverview(actor, from, monthStart),
      generatedAt: new Date(),
    };
  }

  private async familyOverview(actor: StaffActor, dayStart: Date, monthStart: Date) {
    const group: Prisma.FamilyGroupWhereInput = { tenantId: actor.tenantId, ...(actor.branchId && { branchId: actor.branchId }) };
    const [activeGroups, today, month, balance, pendingRewards, pendingRedemptions, attention] = await Promise.all([
      this.prisma.familyGroup.count({ where: { ...group, status: 'ACTIVE' } }),
      this.prisma.familyContribution.aggregate({ where: { group, createdAt: { gte: dayStart } }, _sum: { amount: true }, _count: true }),
      this.prisma.familyContribution.aggregate({ where: { group, createdAt: { gte: monthStart } }, _sum: { amount: true }, _count: true }),
      this.prisma.familyGroup.aggregate({ where: group, _sum: { balance: true } }),
      this.prisma.familyReward.count({ where: { group, status: { in: ['EARNED', 'PENDING', 'APPROVED', 'PREPARED'] } } }),
      this.prisma.familyRedemption.count({ where: { group, status: { in: ['REQUESTED', 'APPROVED'] } } }),
      this.prisma.familyCapture.count({ where: { requiresAttention: true, refund: null, payment: { group } } }),
    ]);
    return {
      activeGroups,
      todayCollection: { amount: money(D(today._sum.amount)).toFixed(2), count: today._count },
      monthCollection: { amount: money(D(month._sum.amount)).toFixed(2), count: month._count },
      totalBalance: money(D(balance._sum.balance)).toFixed(2),
      pendingRewards,
      pendingRedemptions,
      capturesNeedingReview: attention,
    };
  }
}
