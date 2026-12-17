import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { INSTALLMENT_STATUS, PAYMENT_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import type { AdminInstallment } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';
import { useAdminList } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { CustomerCell } from '../components/tables';
import { useSchemeOptions } from './enrollments-page';

export default function InstallmentsPage() {
  const navigate = useNavigate();
  const { values, page, set } = useListParams<{ status: string; schemeId: string; branchId: string; from: string; to: string }>({ status: 'UPCOMING', schemeId: 'ALL', branchId: '', from: '', to: '' });
  const schemes = useSchemeOptions();
  const q = useAdminList<AdminInstallment>('installments', '/installments', {
    page,
    status: values.status,
    search: values.search,
    schemeId: values.schemeId === 'ALL' ? undefined : values.schemeId,
    branchId: values.branchId || undefined,
    from: values.from || undefined,
    to: values.to || undefined,
  });
  const cols: Column<AdminInstallment>[] = [
    { key: 'c', header: 'Customer', cell: (i) => <CustomerCell name={i.customer.fullName} code={i.customer.customerCode} /> },
    { key: 'e', header: 'Plan', cell: (i) => <span>{i.enrollment.schemeName}<span className="block font-mono text-[11px] text-muted">{i.enrollment.enrollmentNumber}</span></span> },
    { key: 'n', header: '#', align: 'center', cell: (i) => <span className="tabular">{i.sequence}/{i.enrollment.installmentCount}</span> },
    { key: 'd', header: 'Due', cell: (i) => <span className={i.isOverdue ? 'font-semibold text-danger' : undefined}>{formatDate(i.dueDate)}</span> },
    { key: 'a', header: 'Amount', align: 'right', cell: (i) => <Amount value={i.amount} className="text-ink" /> },
    { key: 'p', header: 'Paid', cell: (i) => (i.paidAt ? formatDateTime(i.paidAt) : '—') },
    { key: 'l', header: 'Last attempt', cell: (i) => (i.lastAttempt ? <StatusBadge status={i.lastAttempt.status} map={PAYMENT_STATUS} /> : '—') },
    { key: 'b', header: 'Branch', cell: (i) => i.branch?.name ?? '—' },
    { key: 's', header: 'Status', cell: (i) => <StatusBadge status={i.displayStatus} map={INSTALLMENT_STATUS} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Finance" title="Installments" description="Upcoming, overdue and paid installments. To collect at the counter, open the enrollment." />
      <FilterChips
        label="Installment status"
        className="mb-4"
        value={values.status}
        onChange={(v) => set({ status: v })}
        options={[{ value: 'UPCOMING', label: 'Upcoming' }, { value: 'OVERDUE', label: 'Overdue' }, { value: 'PENDING', label: 'All pending' }, { value: 'PAID', label: 'Paid' }]}
      />
      <FilterBar>
        <SearchBar className="sm:w-64" placeholder="Customer, mobile, enrollment" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-52" />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="Due from" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="Due to" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(i) => navigate(`/admin/enrollments/${i.enrollment.id}`)} empty="No installments match these filters" caption="Installments" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
