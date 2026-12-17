import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, FilterChips, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { ORDER_PAYMENT_STATUS, ORDER_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import type { Order } from '@/types/api';
import { formatDateTime } from '@/utils/format';
import { useAdminList } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { ExportButton } from '../components/export-button';
import { CustomerCell } from '../components/tables';

type Row = Order & { itemCount: number; items: { name: string; quantity: number }[] };

export default function AdminOrdersPage() {
  const navigate = useNavigate();
  const { values, page, set } = useListParams<{ status: string; paymentStatus: string; branchId: string; from: string; to: string }>({ status: 'ALL', paymentStatus: 'ALL', branchId: '', from: '', to: '' });
  const params = {
    page,
    search: values.search,
    status: values.status === 'ALL' ? undefined : values.status,
    paymentStatus: values.paymentStatus === 'ALL' ? undefined : values.paymentStatus,
    branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined,
    from: values.from || undefined,
    to: values.to || undefined,
  };
  const q = useAdminList<Row>('orders', '/admin/orders', params);
  const counts = (q.data as unknown as { statusCounts?: Record<string, number> } | undefined)?.statusCounts ?? {};

  const cols: Column<Row>[] = [
    { key: 'd', header: 'Date', cell: (o) => <span className="whitespace-nowrap">{formatDateTime(o.placedAt)}</span> },
    { key: 'n', header: 'Order', cell: (o) => <span className="font-mono text-xs font-semibold text-ink">{o.orderNumber}</span> },
    { key: 'c', header: 'Customer', cell: (o) => <CustomerCell name={o.customer?.fullName} code={o.customer?.customerCode} /> },
    { key: 'i', header: 'Products', cell: (o) => <span className="block max-w-[260px] truncate text-ink-2">{o.items.map((i) => (i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name)).join(', ')}</span> },
    { key: 'q', header: 'Qty', align: 'center', cell: (o) => o.itemCount },
    { key: 'a', header: 'Amount', align: 'right', cell: (o) => <Amount value={o.total} className="text-ink" /> },
    { key: 'p', header: 'Payment', cell: (o) => <StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} /> },
    { key: 's', header: 'Status', cell: (o) => <StatusBadge status={o.status} map={ORDER_STATUS} /> },
    { key: 'b', header: 'Branch', cell: (o) => o.branch?.name ?? '—' },
  ];

  return (
    <>
      <PageHeader eyebrow="Ecommerce" title="Orders" description="Every status change is recorded with who made it and when." actions={<ExportButton reportType="orders" params={{ status: params.status, from: params.from, to: params.to, branchId: params.branchId }} />} />
      <FilterChips
        label="Order status"
        className="mb-4"
        options={[{ value: 'ALL', label: 'All' }, ...Object.entries(ORDER_STATUS).map(([k, m]) => ({ value: k, label: m.label, count: counts[k] ?? 0 }))]}
        value={values.status}
        onChange={(v) => set({ status: v })}
      />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Order ID, customer, mobile or SKU" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Payment" value={values.paymentStatus} onChange={(v) => set({ paymentStatus: v })} options={[['ALL', 'All payments'], ...Object.entries(ORDER_PAYMENT_STATUS).map(([k, m]) => [k, m.label] as [string, string])]} />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(o) => navigate(`/admin/orders/${o.id}`)} empty="No orders" caption="Orders" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
