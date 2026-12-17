import { PageHeader } from '@/components/common/page';
import { FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { useListParams } from '@/hooks/use-list-params';
import type { Enrollment, Scheme } from '@/types/api';
import { useAdminList } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { EnrollmentsTable } from '../components/tables';

export function useSchemeOptions(): [string, string][] {
  const q = useAdminList<Scheme>('schemes', '/schemes', { limit: 100 });
  return [['ALL', 'All schemes'], ...(q.data?.items.map((s) => [s.id, s.name] as [string, string]) ?? [])];
}

export default function EnrollmentsPage() {
  const { values, page, set } = useListParams<{ status: string; schemeId: string; branchId: string }>({ status: 'ALL', schemeId: 'ALL', branchId: '' });
  const schemes = useSchemeOptions();
  const q = useAdminList<Enrollment>('enrollments', '/enrollments', {
    page,
    search: values.search,
    status: values.status === 'ALL' ? undefined : values.status,
    schemeId: values.schemeId === 'ALL' ? undefined : values.schemeId,
    branchId: values.branchId || undefined,
  });
  return (
    <>
      <PageHeader eyebrow="Members" title="Enrollments" description="Every customer plan with its progress and next due installment." />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Enrollment no., customer, mobile" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ['PENDING_PAYMENT', 'Awaiting first payment'], ['ACTIVE', 'Active'], ['COMPLETED', 'All paid'], ['MATURED', 'Matured'], ['REDEEMED', 'Redeemed'], ['CANCELLED', 'Cancelled']]} />
        <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-56" />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
      </FilterBar>
      <EnrollmentsTable rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
