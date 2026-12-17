import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { StatCard } from '@/components/common/cards';
import { DataTable, type Column } from '@/components/common/data-table';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Badge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import { useAdminGet, useAdminList } from '../api';

interface Summary {
  individual: {
    paymentTotal: string; ledgerContributions: string; enrollmentTotalPaid: string; ledgerNet: string; enrollmentLedgerBalance: string;
    unappliedReceipts: { count: number; amount: string }; matches: boolean;
  };
  family: { captureTotal: string; contributionTotal: string; ledgerTotal: string; cachedBalance: string; capturesNeedingReview: number; matches: boolean };
  generatedAt: string;
}
interface EnrollmentRow {
  id: string; enrollmentNumber: string; customerName: string; status: string;
  paymentTotal: string; unappliedTotal: string; ledgerContributions: string; ledgerNet: string; totalPaid: string; ledgerBalance: string; matches: boolean;
}

const Result = ({ ok }: { ok: boolean }) =>
  ok ? <Badge tone="success">Matched</Badge> : <Badge tone="danger">Discrepancy</Badge>;

/** Read-only comparison of independent financial sources. Nothing here changes a record. */
export default function ReconciliationPage() {
  const { values, page, set } = useListParams<{ search: string; scope: string }>({ search: '', scope: 'discrepancies' });
  const summary = useAdminGet<Summary>('reconciliation', '/admin/reconciliation');
  const rows = useAdminList<EnrollmentRow>('reconciliation', '/admin/reconciliation/enrollments', {
    page, limit: 25, search: values.search || undefined, onlyDiscrepancies: values.scope === 'discrepancies' || undefined,
  });

  const cols: Column<EnrollmentRow>[] = [
    { key: 'e', header: 'Enrollment', cell: (r) => <Link className="hover:underline" to={`/admin/enrollments/${r.id}`}>{r.enrollmentNumber}<span className="block text-[11px] text-muted">{r.customerName} · {r.status.toLowerCase()}</span></Link> },
    { key: 'p', header: 'Applied payments', align: 'right', cell: (r) => <Amount value={r.paymentTotal} /> },
    { key: 'l', header: 'Ledger contributions', align: 'right', cell: (r) => <Amount value={r.ledgerContributions} /> },
    { key: 't', header: 'Enrollment total paid', align: 'right', cell: (r) => <Amount value={r.totalPaid} /> },
    { key: 'n', header: 'Ledger net', align: 'right', cell: (r) => <Amount value={r.ledgerNet} /> },
    { key: 'b', header: 'Cached balance', align: 'right', cell: (r) => <Amount value={r.ledgerBalance} /> },
    { key: 'u', header: 'Unapplied', align: 'right', cell: (r) => (Number(r.unappliedTotal) > 0 ? <Amount value={r.unappliedTotal} className="text-warning" /> : '—') },
    { key: 'r', header: 'Result', cell: (r) => <Result ok={r.matches} /> },
  ];

  const s = summary.data;
  return (
    <>
      <PageHeader
        eyebrow="Finance"
        title="Financial reconciliation"
        description="Compares payment totals, ledger totals, enrollment totals and family contribution totals. Reconciliation never modifies financial records; correct differences with ledger adjustments or refunds."
        actions={<Button variant="outline" onClick={() => { void summary.refetch(); void rows.refetch(); }}>Run again</Button>}
      />
      {summary.isPending ? <CardSkeleton /> : summary.isError ? <ErrorState error={summary.error} onRetry={() => summary.refetch()} /> : s && (
        <div className="mb-8 grid gap-5 lg:grid-cols-2">
          <section className="rounded-xl border border-line bg-surface p-6">
            <SectionHeading eyebrow="Individual savings" title={<span className="flex items-center gap-2">{s.individual.matches ? <CheckCircle2 className="size-5 text-success" /> : <AlertTriangle className="size-5 text-danger" />} Payments and ledger</span>} />
            <InfoRow label="Applied payments" value={<Amount value={s.individual.paymentTotal} />} />
            <InfoRow label="Ledger contributions (payments − refunds)" value={<Amount value={s.individual.ledgerContributions} />} />
            <InfoRow label="Enrollment total paid" value={<Amount value={s.individual.enrollmentTotalPaid} />} />
            <InfoRow label="Ledger net balance" value={<Amount value={s.individual.ledgerNet} />} />
            <InfoRow label="Enrollment cached balance" value={<Amount value={s.individual.enrollmentLedgerBalance} />} strong />
            {s.individual.unappliedReceipts.count > 0 && (
              <p className="mt-3 text-sm text-warning">{s.individual.unappliedReceipts.count} received payment(s) were not credited and need a refund or review (<Amount value={s.individual.unappliedReceipts.amount} />).</p>
            )}
          </section>
          <section className="rounded-xl border border-line bg-surface p-6">
            <SectionHeading eyebrow="Family savings" title={<span className="flex items-center gap-2">{s.family.matches ? <CheckCircle2 className="size-5 text-success" /> : <AlertTriangle className="size-5 text-danger" />} Captures and family ledger</span>} action={<Link className="text-sm font-semibold text-brand-ink hover:underline" to="/admin/family/reconciliation">By family</Link>} />
            <InfoRow label="Credited gateway captures" value={<Amount value={s.family.captureTotal} />} />
            <InfoRow label="Family contributions" value={<Amount value={s.family.contributionTotal} />} />
            <InfoRow label="Family ledger total" value={<Amount value={s.family.ledgerTotal} />} />
            <InfoRow label="Family cached balances" value={<Amount value={s.family.cachedBalance} />} strong />
            {s.family.capturesNeedingReview > 0 && <p className="mt-3 text-sm text-warning">{s.family.capturesNeedingReview} capture(s) need a refund or review.</p>}
          </section>
        </div>
      )}
      {s && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <StatCard label="Enrollments with discrepancies" value={rows.data?.meta && values.scope === 'discrepancies' ? rows.data.meta.total : '—'} tone={rows.data?.meta.total ? 'danger' : 'success'} />
          <StatCard label="Unapplied individual receipts" value={s.individual.unappliedReceipts.count} tone={s.individual.unappliedReceipts.count ? 'warning' : 'default'} />
          <StatCard label="Family captures to review" value={s.family.capturesNeedingReview} tone={s.family.capturesNeedingReview ? 'warning' : 'default'} />
        </div>
      )}
      <FilterBar>
        <SearchBar value={values.search} onChange={(v) => set({ search: v })} placeholder="Enrollment number, customer or mobile" />
        <FilterChips label="Show" options={[{ value: 'discrepancies', label: 'Discrepancies' }, { value: 'all', label: 'All enrollments' }]} value={values.scope} onChange={(v) => set({ scope: v })} />
      </FilterBar>
      <DataTable
        columns={cols}
        rows={rows.data?.items ?? []}
        loading={rows.isPending}
        error={rows.error}
        onRetry={() => rows.refetch()}
        empty={values.scope === 'discrepancies' ? 'No discrepancies found' : 'No enrollments found'}
        emptyDescription={values.scope === 'discrepancies' ? 'Payments, ledger entries and enrollment totals agree.' : undefined}
      />
      {rows.data && <Pagination page={page} totalPages={rows.data.meta.totalPages} total={rows.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
