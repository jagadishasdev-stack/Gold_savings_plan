import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle, BookCheck, CalendarClock, ClipboardList, Gem, Gift, HandCoins, IndianRupee, Megaphone, Package, PackageX, RefreshCw, ShoppingBag, ToggleRight, TrendingUp, Users, UsersRound, WalletCards,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { request, staffApi } from '@/api/client';
import { Amount } from '@/components/common/amount';
import { StatCard } from '@/components/common/cards';
import { ChartCard, chartAxis, chartTooltip, compactInr } from '@/components/common/chart-card';
import { PageHeader, SectionHeading } from '@/components/common/page';
import { FilterChips } from '@/components/common/search-filter';
import { ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { AdminActivity } from '../components/admin-activity';
import { CreateAdminDialog, useCanCreateAdmin } from '../components/create-admin-dialog';
import { FEATURE_VISIBILITY } from '@/constants/status';
import { useCan } from '@/routes/guards';
import type { AdminDashboard } from '@/types/api';
import { formatDate, formatDateTime, formatMoney, formatMonth, formatNumber, formatRelative } from '@/utils/format';

const BAR_RADIUS: [number, number, number, number] = [4, 4, 0, 0];

export interface Overview {
  todayCollection: { amount: string; count: number };
  todayFailedPayments: number;
  maturedSchemes: number;
  orders: { total: number; today: number; open: number };
  ecommerceSales: { total: string; thisMonth: string };
  products: { active: number; outOfStock: number; lowStock: number };
  features: { key: string; name: string; visibility: 'VISIBLE' | 'HIDDEN' | 'DISABLED'; overrides: number }[];
  promotions: { activeOffers: number; activeBanners: number };
  recentFailedPayments: { id: string; amount: string; createdAt: string; failureReason: string | null; customer: { id: string; fullName: string; customerCode: string }; scheme: string }[];
  lastPaymentAt: string | null;
  family: {
    activeGroups: number;
    todayCollection: { amount: string; count: number };
    monthCollection: { amount: string; count: number };
    totalBalance: string;
    pendingRewards: number;
    pendingRedemptions: number;
    capturesNeedingReview: number;
  };
  generatedAt: string;
}

type Range = 'today' | 'yesterday' | '7d' | '30d';
interface Series {
  range: Range;
  granularity: 'hour' | 'day';
  points: { label: string; date: string; count: number; amount: string }[];
  total: { count: number; amount: string };
}

/**
 * The control room. KPIs refresh by polling (overview every 30 s, the rest every
 * minute) — cheap aggregate queries, no WebSockets needed for figures that change
 * a few times a minute at most.
 */
export default function AdminDashboardPage() {
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const canCreateAdmin = useCanCreateAdmin();
  const can = useCan();
  const q = useQuery({
    queryKey: ['admin', 'dashboard', 'kpis'],
    queryFn: () => request<AdminDashboard>(staffApi, { url: '/admin/dashboard' }),
    refetchInterval: 60_000,
  });
  const overview = useQuery({
    queryKey: ['admin', 'dashboard', 'overview'],
    queryFn: () => request<Overview>(staffApi, { url: '/admin/dashboard/overview' }),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title="Dashboard"
        description="The health of the business at a glance: savings, collections, ecommerce and the customer app."
        actions={
          <div className="flex flex-wrap items-center gap-3">
          {canCreateAdmin && <Button onClick={() => setCreatingAdmin(true)}>Create admin</Button>}
          {overview.data && (
            <p className="flex items-center gap-2 text-xs text-muted" aria-live="polite">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                <span className="relative inline-flex size-2 rounded-full bg-success" />
              </span>
              Live · updated {formatRelative(overview.data.generatedAt)}
              <button type="button" onClick={() => { void overview.refetch(); void q.refetch(); }} className="rounded-full p-1.5 hover:bg-surface-2" aria-label="Refresh now">
                <RefreshCw className="size-3.5" />
              </button>
            </p>
          )}
          </div>
        }
      />
      {creatingAdmin && <CreateAdminDialog onClose={() => setCreatingAdmin(false)} />}
      {can('audit_logs.read') && <AdminActivity />}
      {q.isPending || overview.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)}
        </div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <Content d={q.data} o={overview.data} />
      )}
    </>
  );
}

function Content({ d, o }: { d: AdminDashboard; o?: Overview }) {
  const k = d.kpis;
  const can = useCan();
  const monthly = d.charts.monthlyCollections.map((x) => ({ ...x, value: Number(x.amount), label: formatMonth(x.month) }));
  const schemes = d.charts.schemePerformance.map((x) => ({ ...x, value: Number(x.collected) }));
  const growth = d.charts.customerGrowth.map((x) => ({ ...x, label: formatMonth(x.month) }));
  const today = o?.todayCollection ?? { amount: k.todayCollections.amount, count: k.todayCollections.count };

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total customers" value={formatNumber(k.totalCustomers)} icon={Users} to="/admin/customers" />
        <StatCard label="Active schemes" value={k.activeSchemes} icon={Gem} to="/admin/schemes" hint={o ? `${o.maturedSchemes} plans matured` : undefined} />
        <StatCard label="Active enrollments" value={formatNumber(k.activeEnrollments)} icon={BookCheck} to="/admin/enrollments" />
        <StatCard label="Today's collection" value={formatMoney(o ? Number(today.amount) + Number(o.family.todayCollection.amount) : today.amount, { whole: true })} icon={HandCoins} tone="success" hint={o ? `Individual ${formatMoney(today.amount, { whole: true })} · Family ${formatMoney(o.family.todayCollection.amount, { whole: true })}` : `${today.count} payments`} to="/admin/reports/daily" />
        <StatCard label="Individual collection · month" value={formatMoney(k.monthlyCollections.amount, { whole: true })} icon={TrendingUp} hint={`${k.monthlyCollections.count} payments`} to="/admin/reports/periodic?period=monthly" />
        <StatCard label="Pending payments" value={formatNumber(k.pendingPayments)} icon={WalletCards} tone={k.pendingPayments ? 'warning' : 'default'} hint={o?.todayFailedPayments ? `${o.todayFailedPayments} failed today` : 'In checkout'} to="/admin/payments?status=PENDING" />
        <StatCard label="Overdue installments" value={formatNumber(k.overdueInstallments.count)} icon={CalendarClock} tone="warning" hint={`${formatMoney(k.overdueInstallments.amount, { whole: true })} outstanding`} to="/admin/installments?status=OVERDUE" />
        <StatCard label="Pending redemptions" value={k.pendingRedemptions} icon={ShoppingBag} tone={k.pendingRedemptions ? 'warning' : 'default'} to="/admin/redemptions" />
        {o && can('orders.read') && <StatCard label="Total orders" value={formatNumber(o.orders.total)} icon={ClipboardList} hint={`${o.orders.today} today · ${o.orders.open} open`} to="/admin/orders" />}
        {o && can('orders.read') && <StatCard label="Ecommerce sales" value={formatMoney(o.ecommerceSales.total, { whole: true })} icon={IndianRupee} tone="success" hint={`${formatMoney(o.ecommerceSales.thisMonth, { whole: true })} this month`} to="/admin/reports?type=orders" />}
      </div>

      {o && can('family.read') && (
        <section aria-label="Family savings">
          <SectionHeading eyebrow="Family savings" title="Shared family accounts" action={<Link to="/admin/family" className="text-sm font-semibold text-brand-ink hover:underline">All families</Link>} />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Active family groups" value={formatNumber(o.family.activeGroups)} icon={UsersRound} to="/admin/family" />
            <StatCard label="Family collection · today" value={formatMoney(o.family.todayCollection.amount, { whole: true })} icon={HandCoins} tone="success" hint={`${o.family.todayCollection.count} contributions`} to="/admin/family/contributions" />
            <StatCard label="Family collection · month" value={formatMoney(o.family.monthCollection.amount, { whole: true })} icon={TrendingUp} hint={`${o.family.monthCollection.count} contributions`} to="/admin/family/contributions" />
            <StatCard label="Pending family rewards" value={formatNumber(o.family.pendingRewards)} icon={Gift} tone={o.family.pendingRewards ? 'warning' : 'default'} to="/admin/family/rewards" />
            <StatCard label="Pending family redemptions" value={formatNumber(o.family.pendingRedemptions)} icon={ShoppingBag} tone={o.family.pendingRedemptions ? 'warning' : 'default'} hint={`${formatMoney(o.family.totalBalance, { whole: true })} saved by families`} to="/admin/family/redemptions" />
          </div>
          {o.family.capturesNeedingReview > 0 && (
            <Link to="/admin/family/reconciliation" className="mt-4 flex items-center gap-3 rounded-xl border border-danger/25 bg-danger-soft px-5 py-4 text-sm text-danger">
              <AlertTriangle className="size-4 shrink-0" />
              <span><strong>{o.family.capturesNeedingReview}</strong> family payment{o.family.capturesNeedingReview > 1 ? 's' : ''} captured but not credited — review and refund.</span>
            </Link>
          )}
        </section>
      )}

      {k.paymentsNeedingAttention > 0 && (
        <Link to="/admin/payments?requiresAttention=true" className="flex items-center gap-3 rounded-xl border border-danger/25 bg-danger-soft px-5 py-4 text-sm text-danger">
          <AlertTriangle className="size-4 shrink-0" />
          <span>
            <strong>{k.paymentsNeedingAttention}</strong> payment{k.paymentsNeedingAttention > 1 ? 's' : ''} captured but not applied (e.g. duplicate payments) — review and refund.
          </span>
        </Link>
      )}

      <CollectionChart />

      {o && <BusinessOverview o={o} />}

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard title="Monthly collections" subtitle="Last 12 months" table={{ headers: ['Month', 'Amount', 'Payments'], rows: monthly.map((x) => [x.label, formatMoney(x.amount), x.count]) }}>
          <ResponsiveContainer>
            <BarChart data={monthly} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" {...chartAxis} />
              <YAxis tickFormatter={compactInr} width={52} {...chartAxis} />
              <Tooltip {...chartTooltip} cursor={{ fill: 'var(--surface-2)' }} formatter={(v, _n, item) => [`${formatMoney(Number(v))} · ${item.payload.count} payments`, 'Collected']} />
              <Bar dataKey="value" fill="var(--chart-1)" radius={BAR_RADIUS} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Scheme performance" subtitle="Total collected per scheme" table={{ headers: ['Scheme', 'Collected', 'Enrollments', 'Active'], rows: schemes.map((x) => [x.name, formatMoney(x.collected), x.enrollments, x.active]) }}>
          <ResponsiveContainer>
            <BarChart data={schemes} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }} barCategoryGap="30%">
              <CartesianGrid horizontal={false} stroke="var(--line)" />
              <XAxis type="number" tickFormatter={compactInr} {...chartAxis} />
              <YAxis type="category" dataKey="name" width={150} {...chartAxis} tick={{ fill: 'var(--ink-2)', fontSize: 12 }} />
              <Tooltip {...chartTooltip} cursor={{ fill: 'var(--surface-2)' }} formatter={(v, _n, item) => [`${formatMoney(Number(v))} · ${item.payload.enrollments} enrollments (${item.payload.active} active)`, 'Collected']} />
              <Bar dataKey="value" fill="var(--chart-1)" radius={[0, 4, 4, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Customer growth"
          subtitle="Total customers, last 12 months"
          headline={<p className="text-sm text-muted">+{growth.reduce((s, x) => s + x.newCustomers, 0)} in 12 months</p>}
          table={{ headers: ['Month', 'New customers', 'Total'], rows: growth.map((x) => [x.label, x.newCustomers, x.total]) }}
          className="xl:col-span-2"
        >
          <ResponsiveContainer>
            <LineChart data={growth} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" {...chartAxis} />
              <YAxis allowDecimals={false} width={40} {...chartAxis} />
              <Tooltip {...chartTooltip} formatter={(v, _n, item) => [`${v} total · +${item.payload.newCustomers} new`, 'Customers']} />
              <Line type="monotone" dataKey="total" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--surface)', strokeWidth: 2 }} activeDot={{ r: 5, stroke: 'var(--surface)', strokeWidth: 2 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </div>
  );
}

const RANGES: { value: Range; label: string }[] = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

/** Daily collection chart: amount per day (or per hour for a single day); payment counts in the tooltip and table. */
function CollectionChart() {
  const [range, setRange] = useState<Range>('7d');
  const q = useQuery({
    queryKey: ['admin', 'dashboard', 'collections', range],
    queryFn: () => request<Series>(staffApi, { url: '/admin/dashboard/collections', params: { range } }),
    refetchInterval: range === 'today' ? 30_000 : 120_000,
  });
  const data = (q.data?.points ?? []).map((p) => ({ ...p, value: Number(p.amount) }));
  const hourly = q.data?.granularity === 'hour';
  return (
    <section>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SectionHeading title="Daily collection" className="!mb-0" />
        <FilterChips label="Range" options={RANGES} value={range} onChange={setRange} />
      </div>
      <ChartCard
        title={RANGES.find((r) => r.value === range)!.label}
        subtitle={hourly ? 'Collected per hour' : 'Collected per day'}
        headline={
          q.data && (
            <div>
              <Amount value={q.data.total.amount} className="font-display text-2xl text-ink" />
              <p className="text-xs text-muted">{formatNumber(q.data.total.count)} payments</p>
            </div>
          )
        }
        table={{ headers: [hourly ? 'Hour' : 'Date', 'Payments', 'Collected'], rows: data.map((x) => [x.label, x.count, formatMoney(x.amount)]) }}
      >
        {q.isPending ? (
          <Skeleton className="size-full rounded-lg" />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} compact />
        ) : (
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="label" tickFormatter={(v) => (hourly ? String(v).slice(0, 2) : formatDate(v).slice(0, 6))} minTickGap={hourly ? 8 : 20} {...chartAxis} />
              <YAxis tickFormatter={compactInr} width={52} {...chartAxis} />
              <Tooltip
                {...chartTooltip}
                cursor={{ fill: 'var(--surface-2)' }}
                labelFormatter={(v) => (hourly ? `${v}` : formatDate(String(v), 'long'))}
                formatter={(v, _n, item) => [`${formatMoney(Number(v))} · ${item.payload.count} payment${item.payload.count === 1 ? '' : 's'}`, 'Collected']}
              />
              <Bar dataKey="value" fill="var(--chart-1)" radius={BAR_RADIUS} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
    </section>
  );
}

/** Answers the "control room" questions that are not already a KPI tile. */
function BusinessOverview({ o }: { o: Overview }) {
  const can = useCan();
  const enabled = o.features.filter((f) => f.visibility !== 'DISABLED').length;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card className="p-5 lg:col-span-2">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-xl font-semibold text-ink">Failed payments</h3>
          <Link to="/admin/payments?status=FAILED" className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>
        </div>
        {o.recentFailedPayments.length === 0 ? (
          <p className="mt-4 text-sm text-muted">No failed payments in the last 7 days.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {o.recentFailedPayments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <Link to={`/admin/customers/${p.customer.id}`} className="font-semibold text-ink hover:underline">{p.customer.fullName}</Link>
                  <span className="block truncate text-xs text-muted">{p.scheme} · {p.failureReason ?? 'Declined'} · {formatDateTime(p.createdAt)}</span>
                </span>
                <Amount value={p.amount} className="text-danger" />
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-4">
        {can('products.read') && (
          <Card className="p-5">
            <h3 className="font-display text-xl font-semibold text-ink">Catalogue</h3>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Mini icon={Package} label="Active" value={o.products.active} to="/admin/products?status=ACTIVE" />
              <Mini icon={PackageX} label="Out of stock" value={o.products.outOfStock} to="/admin/inventory?stock=OUT" tone={o.products.outOfStock ? 'warning' : undefined} />
              <Mini icon={AlertTriangle} label="Low stock" value={o.products.lowStock} to="/admin/inventory?stock=LOW" tone={o.products.lowStock ? 'warning' : undefined} />
            </dl>
          </Card>
        )}
        <Card className="p-5">
          <h3 className="font-display text-xl font-semibold text-ink">Promotions</h3>
          <p className="mt-2 flex items-center gap-2 text-sm text-ink-2"><Megaphone className="size-4 text-brand-ink" /> {o.promotions.activeOffers} active offers · {o.promotions.activeBanners} live banners</p>
        </Card>
      </div>

      {can('app_features.read') && (
        <Card className="p-5 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 font-display text-xl font-semibold text-ink"><ToggleRight className="size-5 text-brand-ink" /> Customer app features</h3>
            <Link to="/admin/app-control/features" className="text-sm font-semibold text-brand-ink hover:underline">Manage</Link>
          </div>
          <p className="mt-1 text-xs text-muted">{enabled} of {o.features.length} features available to customers</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {o.features.map((f) => (
              <li key={f.key} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[13px]">
                <span className="font-semibold text-ink">{f.name}</span>
                <StatusBadge status={f.visibility} map={FEATURE_VISIBILITY} />
                {f.overrides > 0 && <span className="text-[11px] text-muted">+{f.overrides} branch rule{f.overrides > 1 ? 's' : ''}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Mini({ icon: Icon, label, value, to, tone }: { icon: typeof Package; label: string; value: number; to: string; tone?: 'warning' }) {
  return (
    <Link to={to} className="rounded-lg p-2 transition-colors hover:bg-surface-2">
      <Icon className={`mx-auto size-4 ${tone ? 'text-warning' : 'text-brand-ink'}`} />
      <dd className="mt-1 font-display text-2xl font-semibold text-ink tabular">{value}</dd>
      <dt className="text-[11px] text-muted">{label}</dt>
    </Link>
  );
}
