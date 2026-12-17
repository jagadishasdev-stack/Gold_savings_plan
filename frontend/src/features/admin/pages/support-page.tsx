import { Link } from 'react-router-dom';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { FilterChips, Pagination } from '@/components/common/search-filter';
import { useListParams } from '@/hooks/use-list-params';
import type { SupportRequest } from '@/types/api';
import { formatDateTime, maskMobile } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';

export default function SupportPage() {
  const { values, page, set } = useListParams<{ status: string }>({ status: 'OPEN' });
  const q = useAdminList<SupportRequest>('support', '/support-requests', { page, status: values.status === 'ALL' ? undefined : values.status });
  const update = useAdminMutation<{ id: string; status: string }>((v) => ({ method: 'PATCH', url: `/support-requests/${v.id}`, data: { status: v.status } }), { invalidate: ['support'], success: 'Updated' });
  const cols: Column<SupportRequest>[] = [
    { key: 'd', header: 'Received', cell: (s) => <span className="whitespace-nowrap">{formatDateTime(s.createdAt)}</span> },
    { key: 'c', header: 'Customer', cell: (s) => (s.customer ? <Link to={`/admin/customers/${s.customer.id}`} className="font-semibold text-brand-ink hover:underline">{s.customer.fullName}<span className="block text-xs font-normal text-muted">{maskMobile(s.customer.mobile)}</span></Link> : '—') },
    { key: 'm', header: 'Message', cell: (s) => <span className="block max-w-lg"><span className="font-semibold text-ink">{s.subject}</span> <span className="text-xs text-muted">· {s.category.toLowerCase()}</span><span className="mt-0.5 block text-ink-2">{s.message}</span></span> },
    { key: 's', header: 'Status', cell: (s) => <SimpleSelect label="Status" value={s.status} onChange={(v) => update.mutate({ id: s.id, status: v })} options={[['OPEN', 'Open'], ['IN_PROGRESS', 'In progress'], ['RESOLVED', 'Resolved'], ['CLOSED', 'Closed']]} className="w-36" /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Members" title="Support requests" description="Messages sent from the customer app's Contact Us screen." />
      <FilterChips label="Status" className="mb-5" value={values.status} onChange={(v) => set({ status: v })} options={[{ value: 'OPEN', label: 'Open' }, { value: 'IN_PROGRESS', label: 'In progress' }, { value: 'RESOLVED', label: 'Resolved' }, { value: 'ALL', label: 'All' }]} />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} dim={q.isPlaceholderData} empty="No support requests" caption="Support requests" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
