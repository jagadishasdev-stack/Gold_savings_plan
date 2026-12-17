import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Amount } from '@/components/common/amount';
import { ChartCard, chartAxis, chartTooltip, compactInr } from '@/components/common/chart-card';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, FilterChips } from '@/components/common/search-filter';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Card } from '@/components/ui/card';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate, formatMoney, formatMonth, formatNumber } from '@/utils/format';
import { useAdminGet } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { ExportButton } from '../components/export-button';
import { useSchemeOptions } from './enrollments-page';

type Period = 'daily' | 'weekly' | 'monthly' | 'yearly';
interface Row {
  period: string;
  collections: { count: number; amount: string };
  failedPayments: number;
  newCustomers: number;
  enrollments: number;
  orders: { count: number; amount: string };
  redemptions: { count: number; amount: string };
  familyCollections: { count: number; amount: string };
  familyGroups: number;
}
interface PeriodReport {
  period: Period;
  range: { from: string; to: string };
  rows: Row[];
  totals: Omit<Row, 'period'>;
}

const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
const back = (days: number) => new Date(Date.now() + 5.5 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
const DEFAULT_FROM: Record<Period, () => string> = { daily: () => back(29), weekly: () => back(7 * 12), monthly: () => `${today().slice(0, 4)}-01-01`, yearly: () => `${Number(today().slice(0, 4)) - 4}-01-01` };

const METRICS = [
  { value: 'collections', label: 'Collections', money: true, get: (r: Row) => Number(r.collections.amount) },
  { value: 'familyCollections', label: 'Family collections', money: true, get: (r: Row) => Number(r.familyCollections.amount) },
  { value: 'newCustomers', label: 'New customers', money: false, get: (r: Row) => r.newCustomers },
  { value: 'enrollments', label: 'Enrollments', money: false, get: (r: Row) => r.enrollments },
  { value: 'payments', label: 'Payments', money: false, get: (r: Row) => r.collections.count },
  { value: 'orders', label: 'Order value', money: true, get: (r: Row) => Number(r.orders.amount) },
  { value: 'redemptions', label: 'Redemptions', money: false, get: (r: Row) => r.redemptions.count },
] as const;

/** Daily / weekly / monthly / yearly comparison of collections, customers, enrollments, payments, orders and redemptions. */
export default function PeriodReportPage() {
  const { values, set } = useListParams<{ period: string; from: string; to: string; branchId: string; schemeId: string; method: string; metric: string }>({
    period: 'monthly', from: '', to: '', branchId: '', schemeId: 'ALL', method: 'ALL', metric: 'collections',
  });
  const period = (['daily', 'weekly', 'monthly', 'yearly'].includes(values.period) ? values.period : 'monthly') as Period;
  const schemes = useSchemeOptions();
  const params = {
    from: values.from || DEFAULT_FROM[period](),
    to: values.to || today(),
    branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined,
    schemeId: values.schemeId !== 'ALL' ? values.schemeId : undefined,
    method: values.method !== 'ALL' ? values.method : undefined,
  };
  const q = useAdminGet<PeriodReport>('period-report', `/admin/business-reports/period/${period}`, params);
  const metric = METRICS.find((m) => m.value === values.metric) ?? METRICS[0];
  const label = (p: string) => (period === 'monthly' ? formatMonth(p.slice(0, 7)) : period === 'yearly' ? p.slice(0, 4) : period === 'weekly' ? `Wk of ${formatDate(p).slice(0, 6)}` : formatDate(p).slice(0, 6));
  const data = (q.data?.rows ?? []).map((r) => ({ label: label(r.period), value: metric.get(r), row: r }));

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Weekly, monthly & yearly"
        description="Compare the business across periods. Filters apply to every figure."
        actions={<ExportButton reportType={`period-${period}`} params={params} />}
      />
      <FilterChips label="Period" className="mb-4" options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]} value={period} onChange={(v) => set({ period: v, from: '', to: '' })} />
      <FilterBar>
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={params.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={params.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
        <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-52" />
        <SimpleSelect label="Payment method" value={values.method} onChange={(v) => set({ method: v })} options={[['ALL', 'All methods'], ...Object.entries(PAYMENT_METHOD_LABEL).map(([k, l]) => [k, l] as [string, string])]} />
      </FilterBar>

      {q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-7">
            <Total label="Individual collections" value={<Amount value={q.data.totals.collections.amount} />} hint={`${formatNumber(q.data.totals.collections.count)} payments`} />
            <Total label="Family collections" value={<Amount value={q.data.totals.familyCollections.amount} />} hint={`${formatNumber(q.data.totals.familyCollections.count)} contributions · ${formatNumber(q.data.totals.familyGroups)} new groups`} />
            <Total label="Failed payments" value={formatNumber(q.data.totals.failedPayments)} />
            <Total label="New customers" value={formatNumber(q.data.totals.newCustomers)} />
            <Total label="Enrollments" value={formatNumber(q.data.totals.enrollments)} />
            <Total label="Orders" value={formatNumber(q.data.totals.orders.count)} hint={formatMoney(q.data.totals.orders.amount, { whole: true })} />
            <Total label="Redemptions" value={formatNumber(q.data.totals.redemptions.count)} hint={formatMoney(q.data.totals.redemptions.amount, { whole: true })} />
          </div>
          <FilterChips label="Chart metric" options={METRICS.map((m) => ({ value: m.value, label: m.label }))} value={metric.value} onChange={(v) => set({ metric: v })} />
          <ChartCard title={metric.label} subtitle={`${period[0].toUpperCase()}${period.slice(1)} · ${formatDate(q.data.range.from)} – ${formatDate(q.data.range.to)}`} table={{ headers: ['Period', metric.label], rows: data.map((d) => [d.label, metric.money ? formatMoney(d.value) : d.value]) }}>
            <ResponsiveContainer>
              <BarChart data={data} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="22%">
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="label" minTickGap={16} {...chartAxis} />
                <YAxis tickFormatter={metric.money ? compactInr : undefined} allowDecimals={false} width={52} {...chartAxis} />
                <Tooltip {...chartTooltip} cursor={{ fill: 'var(--surface-2)' }} formatter={(v) => [metric.money ? formatMoney(Number(v)) : formatNumber(Number(v)), metric.label]} />
                <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-sm">
              <thead>
                <tr className="border-b border-line bg-surface-2/60 text-[11px] uppercase tracking-[0.12em] text-muted">
                  {['Period', 'Payments', 'Collections', 'Family', 'Family groups', 'Failed', 'New customers', 'Enrollments', 'Orders', 'Order value', 'Redemptions'].map((h, i) => (
                    <th key={h} className={`px-4 py-3 font-semibold ${i ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {q.data.rows.map((r) => (
                  <tr key={r.period}>
                    <td className="px-4 py-2.5 font-semibold text-ink">{label(r.period)}</td>
                    <td className="px-4 py-2.5 text-right tabular">{r.collections.count}</td>
                    <td className="px-4 py-2.5 text-right"><Amount value={r.collections.amount} /></td>
                    <td className="px-4 py-2.5 text-right"><Amount value={r.familyCollections.amount} /></td>
                    <td className="px-4 py-2.5 text-right tabular">{r.familyGroups}</td>
                    <td className="px-4 py-2.5 text-right tabular">{r.failedPayments}</td>
                    <td className="px-4 py-2.5 text-right tabular">{r.newCustomers}</td>
                    <td className="px-4 py-2.5 text-right tabular">{r.enrollments}</td>
                    <td className="px-4 py-2.5 text-right tabular">{r.orders.count}</td>
                    <td className="px-4 py-2.5 text-right"><Amount value={r.orders.amount} /></td>
                    <td className="px-4 py-2.5 text-right tabular">{r.redemptions.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}
    </>
  );
}

function Total({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <Card className="p-4">
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-display text-2xl font-semibold text-ink tabular">{value}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </Card>
  );
}
