import { useState } from 'react';
import { FileSpreadsheet, FileText, Printer, Sheet } from 'lucide-react';
import { toast } from 'sonner';
import { cleanParams, download, staffApi } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { PageHeader, SectionHeading } from '@/components/common/page';
import { DatePicker, FilterBar, FilterChips, Pagination } from '@/components/common/search-filter';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import { cn } from '@/utils/cn';
import { filenameFrom, saveBlob } from '@/utils/download';
import { formatDate, formatDateTime, formatNumber } from '@/utils/format';
import { useAdminGet, useAdminList, useAdminMutation } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { useSchemeOptions } from './enrollments-page';

export interface DailySummary {
  period: { from: string; to: string };
  newCustomers: number;
  newEnrollments: number;
  installmentsDue: { count: number; amount: string };
  installmentsCollected: number;
  successfulPayments: number;
  /** Absent in snapshots stored before family reporting existed. */
  individualCollection?: { count: number; amount: string };
  familyCollection?: { count: number; amount: string };
  totalCollection: string;
  failedPayments: { count: number; amount: string };
  pendingPayments: { count: number; amount: string };
  refunds: { count: number; amount: string };
  netCollection: string;
  redemptions: { requested: number; completed: number; completedAmount: string };
  ecommerceOrders: number;
  ecommerceSales: string;
  cancelledOrders: number;
  family?: {
    excludedByMethodFilter: boolean;
    groupsCreated: number;
    membersJoined: number;
    contributions: number;
    contributionAmount: string;
    refunds: { count: number; amount: string };
    rewardsEarned: number;
    rewardsFulfilled: number;
    redemptions: { requested: number; completed: number };
  };
  byMethod: { method: string; count: number; amount: string }[];
  byChannel: { channel: string; count: number; amount: string }[];
  byBranch: { branchId: string | null; branch: string; count: number; amount: string }[];
}

const istDay = (offset = 0) => new Date(Date.now() + 5.5 * 3_600_000 - offset * 86_400_000).toISOString().slice(0, 10);

/** Daily business report: one day or a range, with PDF / Excel / CSV downloads and a print layout. */
export default function DailyReportPage() {
  const { values, set } = useListParams<{ mode: string; date: string; from: string; to: string; branchId: string; schemeId: string; method: string }>({
    mode: 'today', date: istDay(), from: istDay(6), to: istDay(), branchId: '', schemeId: 'ALL', method: 'ALL',
  });
  const { storeName } = useBranding();
  const schemes = useSchemeOptions();
  const [busy, setBusy] = useState<string | null>(null);
  const [from, to] =
    values.mode === 'today' ? [istDay(), istDay()] : values.mode === 'yesterday' ? [istDay(1), istDay(1)] : values.mode === 'date' ? [values.date, values.date] : [values.from, values.to];
  const params = {
    from, to,
    branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined,
    schemeId: values.schemeId !== 'ALL' ? values.schemeId : undefined,
    method: values.method !== 'ALL' ? values.method : undefined,
  };
  const stored = values.mode === 'stored';
  const q = useAdminGet<DailySummary>('daily-report', stored ? null : '/admin/business-reports/daily', params);

  const exportAs = async (format: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(format);
    try {
      const { blob, disposition } = await download(staffApi, '/admin/business-reports/daily/export', cleanParams({ ...params, format }));
      saveBlob(blob, filenameFrom(disposition, `daily-report.${format}`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const s = q.data;
  const title = from === to ? formatDate(from, 'long') : `${formatDate(from)} – ${formatDate(to)}`;

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Daily business report"
        description="Registrations, enrollments, installments, payments, redemptions and ecommerce for the chosen day or range."
        actions={
          !stored && <Can perm="reports.export">
            <Button variant="outline" onClick={() => void exportAs('pdf')} loading={busy === 'pdf'}><Sheet /> PDF</Button>
            <Button variant="outline" onClick={() => void exportAs('xlsx')} loading={busy === 'xlsx'}><FileSpreadsheet /> Excel</Button>
            <Button variant="outline" onClick={() => void exportAs('csv')} loading={busy === 'csv'}><FileText /> CSV</Button>
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          </Can>
        }
      />
      <div className="no-print">
        <FilterChips
          label="Period"
          className="mb-4"
          options={[{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: 'date', label: 'Specific date' }, { value: 'range', label: 'Date range' }, { value: 'stored', label: 'Stored reports' }]}
          value={values.mode}
          onChange={(v) => set({ mode: v })}
        />
        {!stored && <FilterBar>
          {values.mode === 'date' && <DatePicker size="sm" aria-label="Date" value={values.date} max={istDay()} onChange={(e) => set({ date: e.target.value })} />}
          {values.mode === 'range' && (
            <div className="flex items-center gap-2">
              <DatePicker size="sm" aria-label="From" value={values.from} max={values.to} onChange={(e) => set({ from: e.target.value })} />
              <span className="text-muted">–</span>
              <DatePicker size="sm" aria-label="To" value={values.to} min={values.from} max={istDay()} onChange={(e) => set({ to: e.target.value })} />
            </div>
          )}
          <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
          <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-52" />
          <SimpleSelect label="Payment method" value={values.method} onChange={(v) => set({ method: v })} options={[['ALL', 'All methods'], ...Object.entries(PAYMENT_METHOD_LABEL).map(([k, l]) => [k, l] as [string, string])]} />
        </FilterBar>}
      </div>

      {stored && <StoredReports storeName={storeName} />}

      {stored ? null : q.isPending ? (
        <CardSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : s ? (
        <SummaryView s={s} title={title} storeName={storeName} fetching={q.isFetching} />
      ) : null}
    </>
  );
}

/** The printable summary, shared by the live report and stored snapshots. */
function SummaryView({ s, title, storeName, fetching, note }: { s: DailySummary; title: string; storeName: string; fetching?: boolean; note?: string }) {
  const f = s.family;
  return (
        <div className={cn('space-y-6 print:space-y-4', fetching && 'opacity-70 transition-opacity')}>
          <Card className="overflow-hidden">
            <div className="border-b border-line bg-night px-6 py-5 text-on-night">
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-on-night">Daily business summary · {storeName}</p>
              <p className="mt-1 font-display text-3xl font-semibold">{title}</p>
              {note && <p className="mt-1 text-xs text-on-night/70">{note}</p>}
            </div>
            <dl className="grid divide-line sm:grid-cols-2 sm:divide-x">
              <div className="divide-y divide-line">
                <Line label="New customers" value={formatNumber(s.newCustomers)} />
                <Line label="New enrollments" value={formatNumber(s.newEnrollments)} />
                <Line label="Installments due" value={`${formatNumber(s.installmentsDue.count)}`} hint={<Amount value={s.installmentsDue.amount} />} />
                <Line label="Installments paid" value={formatNumber(s.installmentsCollected)} />
                <Line label="Successful payments" value={formatNumber(s.successfulPayments)} />
                {s.individualCollection && <Line label="Individual collection" value={<Amount value={s.individualCollection.amount} />} hint={`${formatNumber(s.individualCollection.count)} payments`} />}
                {s.familyCollection && <Line label="Family collection" value={<Amount value={s.familyCollection.amount} />} hint={f?.excludedByMethodFilter ? 'Not filtered by method' : `${formatNumber(s.familyCollection.count)} contributions`} />}
                <Line label="Total collection" value={<Amount value={s.totalCollection} />} strong />
                <Line label="Refunds" value={formatNumber(s.refunds.count)} hint={<Amount value={s.refunds.amount} />} />
                <Line label="Net collection" value={<Amount value={s.netCollection} />} strong />
              </div>
              <div className="divide-y divide-line">
                <Line label="Failed payments" value={formatNumber(s.failedPayments.count)} tone={s.failedPayments.count ? 'danger' : undefined} />
                <Line label="Pending payments" value={formatNumber(s.pendingPayments.count)} tone={s.pendingPayments.count ? 'warning' : undefined} />
                <Line label="Redemption requests" value={formatNumber(s.redemptions.requested)} />
                <Line label="Redemptions completed" value={formatNumber(s.redemptions.completed)} hint={<Amount value={s.redemptions.completedAmount} />} />
                <Line label="Ecommerce orders" value={formatNumber(s.ecommerceOrders)} />
                <Line label="Ecommerce sales" value={<Amount value={s.ecommerceSales} />} strong />
                <Line label="Cancelled orders" value={formatNumber(s.cancelledOrders)} />
              </div>
            </dl>
          </Card>

          {f && (
            <Card className="overflow-hidden">
              <div className="border-b border-line px-6 py-4"><SectionHeading eyebrow="Family savings" title="Family activity" className="!mb-0" /></div>
              <dl className="grid divide-line sm:grid-cols-2 sm:divide-x">
                <div className="divide-y divide-line">
                  <Line label="Family groups created" value={formatNumber(f.groupsCreated)} />
                  <Line label="Family members joined" value={formatNumber(f.membersJoined)} />
                  <Line label="Family contributions" value={formatNumber(f.contributions)} hint={<Amount value={f.contributionAmount} />} />
                  <Line label="Family refunds" value={formatNumber(f.refunds.count)} hint={<Amount value={f.refunds.amount} />} />
                </div>
                <div className="divide-y divide-line">
                  <Line label="Rewards earned" value={formatNumber(f.rewardsEarned)} />
                  <Line label="Rewards fulfilled" value={formatNumber(f.rewardsFulfilled)} />
                  <Line label="Family redemption requests" value={formatNumber(f.redemptions.requested)} />
                  <Line label="Family redemptions completed" value={formatNumber(f.redemptions.completed)} />
                </div>
              </dl>
            </Card>
          )}

          <div className="grid gap-6 lg:grid-cols-3">
            <Breakdown title="By payment method" rows={s.byMethod.map((m) => [PAYMENT_METHOD_LABEL[m.method] ?? m.method, m.count, m.amount])} />
            <Breakdown title="Online vs counter" rows={s.byChannel.map((c) => [c.channel === 'ONLINE' ? 'Online' : 'Counter', c.count, c.amount])} />
            <Breakdown title="By branch" rows={s.byBranch.map((b) => [b.branch, b.count, b.amount])} />
          </div>
          {f && <p className="text-xs text-muted">Payment method, channel and branch breakdowns cover individual installment payments.</p>}
        </div>
  );
}

interface SnapshotRow { reportDate: string; generatedAt: string; generatedBy: string; totalCollection: string; netCollection: string; newCustomers: number; familyCollection: string; ecommerceSales: string }

/** End-of-day snapshots stored by the nightly job. They are never recalculated. */
function StoredReports({ storeName }: { storeName: string }) {
  const [page, setPage] = useState(1);
  const [day, setDay] = useState<string | null>(null);
  const [missing, setMissing] = useState(istDay(1));
  const [busy, setBusy] = useState<string | null>(null);
  const list = useAdminList<SnapshotRow>('daily-snapshots', '/admin/business-reports/snapshots', { page, limit: 30 });
  const view = useAdminGet<{ reportDate: string; generatedAt: string; summary: DailySummary }>('daily-snapshots', day ? `/admin/business-reports/snapshots/${day}` : null);
  const store = useAdminMutation<string, { created: boolean; reportDate: string }>((d) => ({ method: 'POST', url: `/admin/business-reports/snapshots/${d}` }), {
    invalidate: ['daily-snapshots'],
    success: (r) => (r.created ? `Stored the report for ${formatDate(r.reportDate)}` : `A stored report already exists for ${formatDate(r.reportDate)}; it was not changed`),
  });

  const exportAs = async (d: string, format: 'pdf' | 'xlsx' | 'csv') => {
    setBusy(format);
    try {
      const { blob, disposition } = await download(staffApi, `/admin/business-reports/snapshots/${d}/export`, { format });
      saveBlob(blob, filenameFrom(disposition, `daily-report-${d}.${format}`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (day) {
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap gap-2">
          <Button variant="ghost" onClick={() => setDay(null)}>← All stored reports</Button>
          <Can perm="reports.export">
            <Button variant="outline" onClick={() => void exportAs(day, 'pdf')} loading={busy === 'pdf'}><Sheet /> PDF</Button>
            <Button variant="outline" onClick={() => void exportAs(day, 'xlsx')} loading={busy === 'xlsx'}><FileSpreadsheet /> Excel</Button>
            <Button variant="outline" onClick={() => void exportAs(day, 'csv')} loading={busy === 'csv'}><FileText /> CSV</Button>
            <Button variant="outline" onClick={() => window.print()}><Printer /> Print</Button>
          </Can>
        </div>
        {view.isPending ? <CardSkeleton /> : view.isError ? <ErrorState error={view.error} onRetry={() => view.refetch()} /> : view.data && (
          <SummaryView s={view.data.summary} title={formatDate(view.data.reportDate, 'long')} storeName={storeName} note={`Stored ${formatDateTime(view.data.generatedAt)} · figures as they were at the end of the day`} />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">A summary of every completed business day is stored automatically after midnight. Stored reports are never recalculated, so later refunds or corrections do not change a report already issued. They cover all branches.</p>
      <div className="flex flex-wrap items-center gap-2">
        <DatePicker size="sm" aria-label="Day to store" value={missing} max={istDay(1)} onChange={(e) => setMissing(e.target.value)} />
        <Button variant="outline" size="sm" loading={store.isPending} disabled={!missing} onClick={() => store.mutate(missing)}>Store missing day</Button>
      </div>
      {list.isPending ? <CardSkeleton /> : list.isError ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : !list.data.items.length ? (
        <EmptyState title="No stored reports yet" description="The first report is stored after the current business day closes." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wider text-muted">{['Day', 'Total collection', 'Family collection', 'Net collection', 'New customers', 'Ecommerce sales', 'Stored', ''].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {list.data.items.map((r) => (
                <tr key={r.reportDate}>
                  <td className="px-4 py-3 font-medium">{formatDate(r.reportDate)}</td>
                  <td className="px-4 py-3"><Amount value={r.totalCollection} /></td>
                  <td className="px-4 py-3"><Amount value={r.familyCollection} /></td>
                  <td className="px-4 py-3"><Amount value={r.netCollection} /></td>
                  <td className="px-4 py-3 tabular">{formatNumber(r.newCustomers)}</td>
                  <td className="px-4 py-3"><Amount value={r.ecommerceSales} /></td>
                  <td className="px-4 py-3 text-xs text-muted">{formatDateTime(r.generatedAt)}<span className="block">{r.generatedBy.startsWith('system') ? 'Automatic' : 'By staff'}</span></td>
                  <td className="px-4 py-3"><Button size="sm" variant="outline" onClick={() => setDay(r.reportDate)}>View</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {list.data && <Pagination page={page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onChange={setPage} />}
    </div>
  );
}

function Line({ label, value, hint, strong, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; strong?: boolean; tone?: 'danger' | 'warning' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-6 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="text-right">
        <span className={cn('tabular', strong ? 'font-display text-xl font-semibold text-ink' : 'font-semibold text-ink', tone === 'danger' && 'text-danger', tone === 'warning' && 'text-warning')}>{value}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </dd>
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: [string, number, string][] }) {
  return (
    <Card className="p-5">
      <SectionHeading title={title} className="!mb-2" />
      {rows.length === 0 ? (
        <p className="text-sm text-muted">No collections in this period.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="sr-only"><tr><th>Name</th><th>Payments</th><th>Amount</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map(([name, count, amount]) => (
              <tr key={name}>
                <td className="py-2 text-ink-2">{name}</td>
                <td className="py-2 text-right text-muted tabular">{count}</td>
                <td className="py-2 text-right"><Amount value={amount} className="text-ink" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
