import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { toDateOnly } from '../../common/utils/dates';
import { PrismaService } from '../../prisma/prisma.service';
import { ReportQueryDto } from './report.dto';

type Row = Record<string, unknown>;
export interface ReportDef {
  title: string;
  columns: { key: string; label: string }[];
  /** Extra permissions, on top of reports.read, needed to run or export this report. */
  permissions?: string[];
  fetch: (actor: StaffActor, q: ReportQueryDto, page: { skip: number; take: number }) => Promise<{ rows: Row[]; total: number }>;
}
export interface ReportContext {
  prisma: PrismaService;
  tz: string;
  range: (q: { from?: string; to?: string }) => { from?: Date; to?: Date };
  dateFilter: (q: { from?: string; to?: string }) => Prisma.DateTimeFilter | undefined;
  branchOf: (actor: StaffActor, q: ReportQueryDto) => string | null | undefined;
}

const ZERO = new Prisma.Decimal(0);
const fixed = (v: Prisma.Decimal.Value | null | undefined, dp = 2) => new Prisma.Decimal(v ?? 0).toFixed(dp);
const label = (v: string) => v.replaceAll('_', ' ').toLowerCase();

/** Family groups visible to this staff member, filtered by the shared report filters (scheme = the plan's parent scheme). */
function familyScope(ctx: ReportContext, actor: StaffActor, q: ReportQueryDto, withSearch = true): Prisma.FamilyGroupWhereInput {
  const branchId = ctx.branchOf(actor, q);
  return {
    tenantId: actor.tenantId,
    ...(branchId && { branchId }),
    ...(q.schemeId && { plan: { schemeId: q.schemeId } }),
    ...(withSearch && q.search && {
      OR: [
        { code: { contains: q.search, mode: 'insensitive' } },
        { name: { contains: q.search, mode: 'insensitive' } },
        { members: { some: { customer: { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { mobile: { contains: q.search } }] } } } },
      ],
    }),
  };
}

/** Individual savings, ledger, family, gold accumulation and monthly reports for the report centre. */
export function savingsReports(ctx: ReportContext) {
  const { prisma } = ctx;
  return {
    enrollments: {
      title: 'Individual savings report',
      columns: [
        { key: 'enrollmentNumber', label: 'Enrollment' }, { key: 'customer', label: 'Customer' }, { key: 'mobile', label: 'Mobile' }, { key: 'scheme', label: 'Scheme' },
        { key: 'model', label: 'Contribution model' }, { key: 'status', label: 'Status' }, { key: 'startDate', label: 'Start' }, { key: 'maturityDate', label: 'Maturity' },
        { key: 'installments', label: 'Installments paid' }, { key: 'totalPaid', label: 'Total paid' }, { key: 'goldWeight', label: 'Gold balance (g)' },
        { key: 'balance', label: 'Balance' }, { key: 'branch', label: 'Branch' },
      ],
      fetch: async (actor, q, page) => {
        const branchId = ctx.branchOf(actor, q);
        const where: Prisma.EnrollmentWhereInput = {
          tenantId: actor.tenantId, ...(branchId && { branchId }), ...(q.schemeId && { schemeId: q.schemeId }), ...(q.status && { status: q.status as never }),
          ...(ctx.dateFilter(q) && { createdAt: ctx.dateFilter(q) }),
          ...(q.search && { OR: [{ enrollmentNumber: { contains: q.search.toUpperCase() } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } }] }),
        };
        const [rows, total] = await prisma.$transaction([
          prisma.enrollment.findMany({
            where, orderBy: { createdAt: 'desc' }, ...page,
            include: { customer: { select: { fullName: true, mobile: true } }, scheme: { select: { name: true } }, branch: { select: { name: true } } },
          }),
          prisma.enrollment.count({ where }),
        ]);
        return {
          total,
          rows: rows.map((e) => ({
            enrollmentNumber: e.enrollmentNumber, customer: e.customer.fullName, mobile: e.customer.mobile, scheme: e.scheme.name, model: label(e.contributionModel),
            status: e.status, startDate: toDateOnly(e.startDate), maturityDate: toDateOnly(e.maturityDate),
            installments: e.contributionModel === 'FLEXIBLE_CONTRIBUTION' ? String(e.paidInstallments) : `${e.paidInstallments} / ${e.installmentCount}`,
            totalPaid: fixed(e.totalPaid), goldWeight: e.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' ? fixed(e.goldBalance, 6) : '', balance: fixed(e.ledgerBalance), branch: e.branch?.name ?? '',
          })),
        };
      },
    },

    ledger: {
      title: 'Ledger report',
      permissions: ['ledger.read'],
      columns: [
        { key: 'date', label: 'Date' }, { key: 'entryNumber', label: 'Entry' }, { key: 'customer', label: 'Customer' }, { key: 'enrollment', label: 'Enrollment' },
        { key: 'scheme', label: 'Scheme' }, { key: 'type', label: 'Type' }, { key: 'direction', label: 'Direction' }, { key: 'amount', label: 'Amount' },
        { key: 'balanceAfter', label: 'Balance after' }, { key: 'reference', label: 'Reference' }, { key: 'description', label: 'Description' }, { key: 'branch', label: 'Branch' },
      ],
      fetch: async (actor, q, page) => {
        const branchId = ctx.branchOf(actor, q);
        const where: Prisma.LedgerEntryWhereInput = {
          tenantId: actor.tenantId, ...(branchId && { branchId }), ...(q.schemeId && { enrollment: { schemeId: q.schemeId } }), ...(q.status && { type: q.status as never }),
          ...(ctx.dateFilter(q) && { createdAt: ctx.dateFilter(q) }),
          ...(q.search && { OR: [{ entryNumber: { contains: q.search.toUpperCase() } }, { reference: { contains: q.search, mode: 'insensitive' } }, { customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { enrollment: { enrollmentNumber: { contains: q.search.toUpperCase() } } }] }),
        };
        const [rows, total] = await prisma.$transaction([
          prisma.ledgerEntry.findMany({
            where, orderBy: [{ createdAt: 'desc' }, { entryNumber: 'desc' }], ...page,
            include: { customer: { select: { fullName: true } }, enrollment: { select: { enrollmentNumber: true, scheme: { select: { name: true } } } }, branch: { select: { name: true } } },
          }),
          prisma.ledgerEntry.count({ where }),
        ]);
        return {
          total,
          rows: rows.map((l) => ({
            date: l.createdAt.toISOString(), entryNumber: l.entryNumber, customer: l.customer.fullName, enrollment: l.enrollment.enrollmentNumber, scheme: l.enrollment.scheme.name,
            type: label(l.type), direction: l.direction, amount: fixed(l.amount), balanceAfter: fixed(l.balanceAfter), reference: l.reference ?? '', description: l.description, branch: l.branch?.name ?? '',
          })),
        };
      },
    },

    'family-groups': {
      title: 'Family savings report',
      permissions: ['family.read'],
      columns: [
        { key: 'code', label: 'Family ID' }, { key: 'name', label: 'Family' }, { key: 'type', label: 'Type' }, { key: 'plan', label: 'Plan' }, { key: 'owner', label: 'Owner' },
        { key: 'status', label: 'Status' }, { key: 'members', label: 'Active members' }, { key: 'contributions', label: 'Contributions' }, { key: 'contributed', label: 'Total contributed' },
        { key: 'balance', label: 'Balance' }, { key: 'goldBalance', label: 'Gold (g)' }, { key: 'createdAt', label: 'Created' }, { key: 'maturityDate', label: 'Maturity' }, { key: 'branch', label: 'Branch' },
      ],
      fetch: async (actor, q, page) => {
        const where: Prisma.FamilyGroupWhereInput = { ...familyScope(ctx, actor, q), ...(q.status && { status: q.status }), ...(ctx.dateFilter(q) && { createdAt: ctx.dateFilter(q) }) };
        const [rows, total] = await prisma.$transaction([
          prisma.familyGroup.findMany({
            where, orderBy: { createdAt: 'desc' }, ...page,
            include: { plan: { select: { name: true } }, owner: { select: { fullName: true } }, branch: { select: { name: true } }, _count: { select: { contributions: true, members: { where: { status: 'ACTIVE' } } } } },
          }),
          prisma.familyGroup.count({ where }),
        ]);
        const sums = await prisma.familyContribution.groupBy({ by: ['groupId'], where: { groupId: { in: rows.map((g) => g.id) } }, _sum: { amount: true } });
        return {
          total,
          rows: rows.map((g) => ({
            code: g.code, name: g.name, type: g.familyType === 'JOINT' ? 'Joint' : 'Immediate', plan: g.plan.name, owner: g.owner.fullName, status: g.status,
            members: g._count.members, contributions: g._count.contributions, contributed: fixed(sums.find((s) => s.groupId === g.id)?._sum.amount),
            balance: fixed(g.balance), goldBalance: g.goldBalance.gt(0) ? fixed(g.goldBalance, 6) : '', createdAt: toDateOnly(g.createdAt), maturityDate: toDateOnly(g.maturityDate), branch: g.branch.name,
          })),
        };
      },
    },

    'family-contributions': {
      title: 'Family contribution report',
      permissions: ['family.read'],
      columns: [
        { key: 'date', label: 'Date' }, { key: 'code', label: 'Family ID' }, { key: 'family', label: 'Family' }, { key: 'member', label: 'Member' }, { key: 'mobile', label: 'Mobile' },
        { key: 'amount', label: 'Amount' }, { key: 'purity', label: 'Purity' }, { key: 'rate', label: 'Rate / g' }, { key: 'weight', label: 'Gold (g)' },
        { key: 'receipt', label: 'Receipt' }, { key: 'paymentStatus', label: 'Payment' },
      ],
      fetch: async (actor, q, page) => {
        const where: Prisma.FamilyContributionWhereInput = { group: familyScope(ctx, actor, q), ...(ctx.dateFilter(q) && { createdAt: ctx.dateFilter(q) }), ...(q.status && { payment: { status: q.status } }) };
        const [rows, total] = await prisma.$transaction([
          prisma.familyContribution.findMany({
            where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], ...page,
            include: { group: { select: { code: true, name: true } }, member: { select: { customer: { select: { fullName: true, mobile: true } } } }, payment: { select: { status: true } } },
          }),
          prisma.familyContribution.count({ where }),
        ]);
        return {
          total,
          rows: rows.map((c) => ({
            date: c.createdAt.toISOString(), code: c.group.code, family: c.group.name, member: c.member.customer.fullName, mobile: c.member.customer.mobile, amount: fixed(c.amount),
            purity: c.goldPurity ?? '', rate: c.goldRate ? fixed(c.goldRate) : '', weight: c.goldWeight ? fixed(c.goldWeight, 6) : '', receipt: c.receiptNumber, paymentStatus: c.payment.status,
          })),
        };
      },
    },

    'family-members': {
      title: 'Family member report',
      permissions: ['family.read'],
      columns: [
        { key: 'code', label: 'Family ID' }, { key: 'family', label: 'Family' }, { key: 'member', label: 'Member' }, { key: 'mobile', label: 'Mobile' }, { key: 'role', label: 'Role' },
        { key: 'status', label: 'Status' }, { key: 'joinedAt', label: 'Joined' }, { key: 'leftAt', label: 'Left' }, { key: 'contributions', label: 'Contributions' }, { key: 'contributed', label: 'Contributed' },
      ],
      fetch: async (actor, q, page) => {
        const where: Prisma.FamilyMemberWhereInput = {
          group: familyScope(ctx, actor, q, false), ...(q.status && { status: q.status }), ...(ctx.dateFilter(q) && { joinedAt: ctx.dateFilter(q) }),
          ...(q.search && { OR: [{ customer: { fullName: { contains: q.search, mode: 'insensitive' } } }, { customer: { mobile: { contains: q.search } } }, { group: { code: { contains: q.search, mode: 'insensitive' } } }, { group: { name: { contains: q.search, mode: 'insensitive' } } }] }),
        };
        const [rows, total] = await prisma.$transaction([
          prisma.familyMember.findMany({ where, orderBy: [{ joinedAt: 'desc' }, { id: 'desc' }], ...page, include: { group: { select: { code: true, name: true } }, customer: { select: { fullName: true, mobile: true } } } }),
          prisma.familyMember.count({ where }),
        ]);
        const sums = await prisma.familyContribution.groupBy({ by: ['memberId'], where: { memberId: { in: rows.map((m) => m.id) } }, _sum: { amount: true }, _count: { _all: true } });
        return {
          total,
          rows: rows.map((m) => {
            const s = sums.find((x) => x.memberId === m.id);
            return {
              code: m.group.code, family: m.group.name, member: m.customer.fullName, mobile: m.customer.mobile, role: m.role, status: m.status,
              joinedAt: toDateOnly(m.joinedAt), leftAt: m.leftAt ? toDateOnly(m.leftAt) : '', contributions: s?._count._all ?? 0, contributed: fixed(s?._sum.amount),
            };
          }),
        };
      },
    },

    'family-rewards': {
      title: 'Family reward report',
      permissions: ['family.read'],
      columns: [
        { key: 'earnedAt', label: 'Earned' }, { key: 'code', label: 'Family ID' }, { key: 'family', label: 'Family' }, { key: 'member', label: 'Member' }, { key: 'trigger', label: 'Trigger' },
        { key: 'rule', label: 'Rule' }, { key: 'reward', label: 'Reward' }, { key: 'type', label: 'Type' }, { key: 'value', label: 'Value' }, { key: 'status', label: 'Status' },
        { key: 'fulfilledBy', label: 'Last update by' }, { key: 'reference', label: 'Reference' },
      ],
      fetch: async (actor, q, page) => {
        const where: Prisma.FamilyRewardWhereInput = { group: familyScope(ctx, actor, q), ...(q.status && { status: q.status }), ...(ctx.dateFilter(q) && { earnedAt: ctx.dateFilter(q) }) };
        const [rows, total] = await prisma.$transaction([
          prisma.familyReward.findMany({
            where, orderBy: [{ earnedAt: 'desc' }, { id: 'desc' }], ...page,
            include: {
              group: { select: { code: true, name: true } }, member: { select: { customer: { select: { fullName: true } } } }, rule: { select: { name: true, trigger: true } },
              fulfillments: { orderBy: { createdAt: 'desc' }, take: 1 },
            },
          }),
          prisma.familyReward.count({ where }),
        ]);
        const actors = await prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.fulfillments.map((f) => f.actorId)) } }, select: { id: true, name: true } });
        return {
          total,
          rows: rows.map((r) => {
            const gift = r.giftSnapshot as { name?: string; type?: string; value?: string };
            const last = r.fulfillments[0];
            return {
              earnedAt: r.earnedAt.toISOString(), code: r.group.code, family: r.group.name, member: r.member?.customer.fullName ?? 'Whole family', trigger: label(r.rule.trigger), rule: r.rule.name,
              reward: gift.name ?? '', type: label(gift.type ?? ''), value: fixed(gift.value), status: r.status,
              fulfilledBy: last ? actors.find((a) => a.id === last.actorId)?.name ?? '' : '', reference: last?.reference ?? '',
            };
          }),
        };
      },
    },

    'gold-accumulation': {
      title: 'Gold accumulation report',
      columns: [
        { key: 'date', label: 'Date' }, { key: 'account', label: 'Account' }, { key: 'source', label: 'Savings type' }, { key: 'customer', label: 'Customer' }, { key: 'amount', label: 'Amount' },
        { key: 'purity', label: 'Purity' }, { key: 'rate', label: 'Rate / g' }, { key: 'rateTime', label: 'Rate time' }, { key: 'weight', label: 'Gold credited (g)' }, { key: 'reference', label: 'Receipt' },
      ],
      fetch: async (actor, q, page) => {
        const { from, to } = ctx.range(q);
        const branchId = ctx.branchOf(actor, q);
        const cond = (alias: string, timeCol: string) => [
          ...(from ? [Prisma.sql`${Prisma.raw(`${alias}.${timeCol}`)} >= ${from}`] : []),
          ...(to ? [Prisma.sql`${Prisma.raw(`${alias}.${timeCol}`)} <= ${to}`] : []),
        ];
        const search = q.search ? `%${q.search}%` : null;
        const familyAllowed = actor.permissions.includes('family.read');
        // Each row is one historical conversion; the rate stored with it is never recalculated.
        const individual = Prisma.sql`
          SELECT p.paid_at AS date, e.enrollment_number AS account, 'Individual' AS source, c.full_name AS customer, p.amount, p.gold_purity::text AS purity,
                 p.gold_rate AS rate, p.gold_rate_at AS "rateTime", p.gold_weight AS weight, p.receipt_number AS reference
            FROM payments p JOIN enrollments e ON e.id = p.enrollment_id JOIN customers c ON c.id = p.customer_id
           WHERE p.tenant_id = ${actor.tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') AND p.gold_weight IS NOT NULL
             ${Prisma.join([Prisma.empty, ...cond('p', 'paid_at')], ' AND ')}
             ${branchId ? Prisma.sql`AND e.branch_id = ${branchId}::uuid` : Prisma.empty}
             ${q.schemeId ? Prisma.sql`AND e.scheme_id = ${q.schemeId}::uuid` : Prisma.empty}
             ${search ? Prisma.sql`AND (c.full_name ILIKE ${search} OR e.enrollment_number ILIKE ${search})` : Prisma.empty}`;
        const family = Prisma.sql`
          SELECT fc.created_at AS date, g.code AS account, 'Family' AS source, cu.full_name AS customer, fc.amount, fc.gold_purity::text AS purity,
                 fc.gold_rate AS rate, fc.rate_timestamp AS "rateTime", fc.gold_weight AS weight, fc.receipt_number AS reference
            FROM family_contributions fc JOIN family_groups g ON g.id = fc.group_id JOIN family_plans fp ON fp.id = g.plan_id
            JOIN family_members m ON m.id = fc.member_id JOIN customers cu ON cu.id = m.customer_id
           WHERE g.tenant_id = ${actor.tenantId}::uuid AND fc.gold_weight IS NOT NULL
             ${Prisma.join([Prisma.empty, ...cond('fc', 'created_at')], ' AND ')}
             ${branchId ? Prisma.sql`AND g.branch_id = ${branchId}::uuid` : Prisma.empty}
             ${q.schemeId ? Prisma.sql`AND fp.scheme_id = ${q.schemeId}::uuid` : Prisma.empty}
             ${search ? Prisma.sql`AND (cu.full_name ILIKE ${search} OR g.code ILIKE ${search} OR g.name ILIKE ${search})` : Prisma.empty}`;
        const base = familyAllowed ? Prisma.sql`${individual} UNION ALL ${family}` : individual;
        const [rows, count] = await Promise.all([
          prisma.$queryRaw<Row[]>`SELECT * FROM (${base}) r ORDER BY date DESC, reference DESC LIMIT ${page.take} OFFSET ${page.skip}`,
          prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM (${base}) r`,
        ]);
        return {
          total: Number(count[0].n),
          rows: rows.map((r) => ({
            date: (r.date as Date).toISOString(), account: r.account, source: r.source, customer: r.customer, amount: fixed(r.amount as Prisma.Decimal),
            purity: r.purity ?? '', rate: fixed(r.rate as Prisma.Decimal), rateTime: r.rateTime ? (r.rateTime as Date).toISOString() : '', weight: fixed(r.weight as Prisma.Decimal, 6), reference: r.reference ?? '',
          })),
        };
      },
    },

    monthly: {
      title: 'Monthly business report',
      columns: [
        { key: 'month', label: 'Month' }, { key: 'newCustomers', label: 'New customers' }, { key: 'enrollments', label: 'New enrollments' }, { key: 'individualPayments', label: 'Individual payments' },
        { key: 'individualCollection', label: 'Individual collection' }, { key: 'familyGroups', label: 'Family groups created' }, { key: 'familyContributions', label: 'Family contributions' },
        { key: 'familyCollection', label: 'Family collection' }, { key: 'totalCollection', label: 'Total collection' }, { key: 'orders', label: 'Orders' }, { key: 'sales', label: 'Ecommerce sales' },
        { key: 'redemptions', label: 'Redemptions completed' },
      ],
      fetch: async (actor, q, page) => {
        const tz = ctx.tz;
        const branchId = ctx.branchOf(actor, q);
        const familyAllowed = actor.permissions.includes('family.read');
        const now = new Date();
        const from = ctx.range(q).from ?? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
        const to = ctx.range(q).to ?? now;
        const br = (alias: string) => (branchId ? Prisma.sql`AND ${Prisma.raw(alias)}.branch_id = ${branchId}::uuid` : Prisma.empty);
        const sch = q.schemeId ? Prisma.sql`AND e.scheme_id = ${q.schemeId}::uuid` : Prisma.empty;
        const fsch = q.schemeId ? Prisma.sql`AND fp.scheme_id = ${q.schemeId}::uuid` : Prisma.empty;
        const m = (col: string) => Prisma.sql`date_trunc('month', ${Prisma.raw(col)} AT TIME ZONE ${tz})`;
        const rows = await prisma.$queryRaw<Row[]>`
          WITH months AS (
            SELECT generate_series(date_trunc('month', ${from}::timestamptz AT TIME ZONE ${tz}), date_trunc('month', ${to}::timestamptz AT TIME ZONE ${tz}), interval '1 month') AS month
          )
          SELECT to_char(mo.month, 'YYYY-MM') AS month,
            (SELECT COUNT(*) FROM customers c WHERE c.tenant_id = ${actor.tenantId}::uuid ${br('c')} AND ${m('c.created_at')} = mo.month)::int AS "newCustomers",
            (SELECT COUNT(*) FROM enrollments e WHERE e.tenant_id = ${actor.tenantId}::uuid ${br('e')} ${sch} AND ${m('e.created_at')} = mo.month)::int AS enrollments,
            (SELECT COUNT(*) FROM payments p JOIN enrollments e ON e.id = p.enrollment_id WHERE p.tenant_id = ${actor.tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') ${br('p')} ${sch} AND ${m('p.paid_at')} = mo.month)::int AS "individualPayments",
            (SELECT COALESCE(SUM(p.amount), 0) FROM payments p JOIN enrollments e ON e.id = p.enrollment_id WHERE p.tenant_id = ${actor.tenantId}::uuid AND p.status IN ('SUCCESS','REFUNDED') ${br('p')} ${sch} AND ${m('p.paid_at')} = mo.month) AS "individualCollection",
            (SELECT COUNT(*) FROM family_groups g JOIN family_plans fp ON fp.id = g.plan_id WHERE g.tenant_id = ${actor.tenantId}::uuid ${br('g')} ${fsch} AND ${m('g.created_at')} = mo.month)::int AS "familyGroups",
            (SELECT COUNT(*) FROM family_contributions fc JOIN family_groups g ON g.id = fc.group_id JOIN family_plans fp ON fp.id = g.plan_id WHERE g.tenant_id = ${actor.tenantId}::uuid ${br('g')} ${fsch} AND ${m('fc.created_at')} = mo.month)::int AS "familyContributions",
            (SELECT COALESCE(SUM(fc.amount), 0) FROM family_contributions fc JOIN family_groups g ON g.id = fc.group_id JOIN family_plans fp ON fp.id = g.plan_id WHERE g.tenant_id = ${actor.tenantId}::uuid ${br('g')} ${fsch} AND ${m('fc.created_at')} = mo.month) AS "familyCollection",
            (SELECT COUNT(*) FROM orders o WHERE o.tenant_id = ${actor.tenantId}::uuid ${br('o')} AND o.status <> 'CANCELLED' AND ${m('o.placed_at')} = mo.month)::int AS orders,
            (SELECT COALESCE(SUM(o.total), 0) FROM orders o WHERE o.tenant_id = ${actor.tenantId}::uuid ${br('o')} AND o.status NOT IN ('CANCELLED','RETURNED') AND ${m('o.placed_at')} = mo.month) AS sales,
            (SELECT COUNT(*) FROM redemption_requests r JOIN enrollments e ON e.id = r.enrollment_id WHERE r.tenant_id = ${actor.tenantId}::uuid ${br('r')} ${sch} AND r.status = 'COMPLETED' AND ${m('r.completed_at')} = mo.month)::int AS redemptions
          FROM months mo ORDER BY mo.month DESC LIMIT ${page.take} OFFSET ${page.skip}`;
        const total = await prisma.$queryRaw<{ n: bigint }[]>`
          SELECT COUNT(*)::bigint AS n FROM generate_series(date_trunc('month', ${from}::timestamptz AT TIME ZONE ${tz}), date_trunc('month', ${to}::timestamptz AT TIME ZONE ${tz}), interval '1 month')`;
        return {
          total: Number(total[0].n),
          rows: rows.map((r) => {
            const family = familyAllowed ? new Prisma.Decimal(r.familyCollection as Prisma.Decimal) : ZERO;
            return {
              ...r,
              familyGroups: familyAllowed ? r.familyGroups : '',
              familyContributions: familyAllowed ? r.familyContributions : '',
              individualCollection: fixed(r.individualCollection as Prisma.Decimal),
              familyCollection: familyAllowed ? family.toFixed(2) : '',
              totalCollection: new Prisma.Decimal(r.individualCollection as Prisma.Decimal).plus(family).toFixed(2),
              sales: fixed(r.sales as Prisma.Decimal),
            };
          }),
        };
      },
    },
  } satisfies Record<string, ReportDef>;
}

export type SavingsReportType = keyof ReturnType<typeof savingsReports>;
