import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { PAYMENT_METHOD_LABEL, PAYMENT_STATUS, TRANSACTION_CATEGORY_LABEL } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import type { Transaction } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatDateTime } from '@/utils/format';
import { useAdminList } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { useSchemeOptions } from './enrollments-page';

export default function AdminTransactionsPage() {
  const navigate = useNavigate();
  const { values, page, set } = useListParams<{ type: string; status: string; schemeId: string; from: string; to: string }>({ type: 'ALL', status: 'ALL', schemeId: 'ALL', from: '', to: '' });
  const schemes = useSchemeOptions();
  const all = (v: string) => (v === 'ALL' ? undefined : v);
  const q = useAdminList<Transaction>('transactions', '/transactions', { page, search: values.search, type: all(values.type), status: all(values.status), schemeId: all(values.schemeId), from: values.from || undefined, to: values.to || undefined });
  const cols: Column<Transaction>[] = [
    { key: 'd', header: 'Date', cell: (t) => <span className="whitespace-nowrap">{formatDateTime(t.occurredAt)}</span> },
    { key: 't', header: 'Type', cell: (t) => TRANSACTION_CATEGORY_LABEL[t.category] + (t.installmentSequence ? ` #${t.installmentSequence}` : '') },
    { key: 'c', header: 'Customer', cell: (t) => <span className="font-semibold text-ink">{t.customerName}</span> },
    { key: 's', header: 'Scheme', cell: (t) => <span>{t.schemeName}<span className="block font-mono text-[11px] text-muted">{t.enrollmentNumber}</span></span> },
    { key: 'm', header: 'Method', cell: (t) => (t.method ? PAYMENT_METHOD_LABEL[t.method] : '—') },
    { key: 'r', header: 'Reference', cell: (t) => <span className="font-mono text-xs">{t.reference ?? '—'}</span> },
    { key: 'a', header: 'Amount', align: 'right', cell: (t) => <Amount value={t.amount} sign={t.direction === 'DEBIT' ? '−' : '+'} className={cn(t.direction === 'CREDIT' && t.status === 'SUCCESS' ? 'text-success' : 'text-ink')} /> },
    { key: 'st', header: 'Status', cell: (t) => <StatusBadge status={t.status} map={PAYMENT_STATUS} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Finance" title="Transactions" description="All payment attempts plus refunds, adjustments, benefits and redemptions." />
      <FilterBar>
        <SearchBar className="sm:w-64" placeholder="Transaction / receipt ID" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Type" value={values.type} onChange={(v) => set({ type: v })} options={[['ALL', 'All types'], ['INSTALLMENT', 'Installments'], ['REFUND', 'Refunds'], ['ADJUSTMENT', 'Adjustments'], ['BENEFIT_CREDIT', 'Benefits'], ['REDEMPTION', 'Redemptions']]} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ['SUCCESS', 'Success'], ['PENDING', 'Pending'], ['FAILED', 'Failed'], ['CANCELLED', 'Cancelled'], ['REFUNDED', 'Refunded']]} />
        <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-52" />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(t) => (t.hasReceipt ? navigate(`/admin/receipts/${t.id}`) : navigate(`/admin/enrollments/${t.enrollmentId}`))} empty="No transactions" caption="Transactions" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
