import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { useListParams } from '@/hooks/use-list-params';
import type { AuditLog } from '@/types/api';
import { useAdminList } from '../api';
import { AuditTable } from '../components/tables';

/** What customers did in the app: registrations, profile changes, enrollments, payments, orders, redemption requests. */
export default function CustomerActivityPage() {
  const { values, page, set } = useListParams<{ from: string; to: string }>({ from: '', to: '' });
  const q = useAdminList<AuditLog>('customer-activity', '/audit-logs', {
    page, actorType: 'CUSTOMER', search: values.search, from: values.from || undefined, to: values.to ? `${values.to}T23:59:59` : undefined, limit: 25,
  });
  return (
    <>
      <PageHeader eyebrow="Customers" title="Customer activity" description="Actions customers took in the app, newest first. Open an entry to see exactly what changed." />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Customer name or action (e.g. ORDER_PLACED)" value={values.search} onChange={(v) => set({ search: v })} />
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
      </FilterBar>
      <AuditTable rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
