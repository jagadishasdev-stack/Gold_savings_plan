import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { SCHEME_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import type { Scheme } from '@/types/api';
import { useAdminList } from '../api';
import { SimpleSelect } from '../components/branch-select';

export default function AdminSchemesPage() {
  const navigate = useNavigate();
  const { values, page, set } = useListParams<{ status: string }>({ status: 'ALL' });
  const q = useAdminList<Scheme>('schemes', '/schemes', { page, search: values.search, status: values.status === 'ALL' ? undefined : values.status });
  const cols: Column<Scheme>[] = [
    {
      key: 'n',
      header: 'Scheme',
      cell: (s) => (
        <span className="flex items-center gap-3">
          {s.imageUrl ? <img src={s.imageUrl} alt="" className="size-11 rounded-md object-cover" /> : <span className="size-11 rounded-md bg-surface-2" />}
          <span>
            <span className="block font-semibold text-ink">{s.name}</span>
            <span className="font-mono text-[11px] text-muted">{s.code}</span>
          </span>
        </span>
      ),
    },
    { key: 'd', header: 'Duration', cell: (s) => `${s.installmentCount} ${s.frequency === 'WEEKLY' ? 'weeks' : 'months'}` },
    { key: 'a', header: 'Installment', align: 'right', cell: (s) => <span><Amount value={s.installmentAmount} className="text-ink" /><span className="block text-[11px] text-muted"><Amount value={s.minInstallmentAmount} className="font-normal" />–<Amount value={s.maxInstallmentAmount} className="font-normal" /></span></span> },
    { key: 't', header: 'Total', align: 'right', cell: (s) => <Amount value={s.totalContribution} /> },
    { key: 'e', header: 'Enrollments', align: 'center', cell: (s) => s._count?.enrollments ?? 0 },
    { key: 'v', header: 'Terms', align: 'center', cell: (s) => `v${s.termsVersion}` },
    { key: 's', header: 'Status', cell: (s) => <StatusBadge status={s.status} map={SCHEME_STATUS} /> },
  ];
  return (
    <>
      <PageHeader
        eyebrow="Catalogue"
        title="Schemes"
        description="Existing enrollments always keep the terms their customers accepted; edits apply to new enrollments."
        actions={
          <Can perm="schemes.create">
            <Button onClick={() => navigate('/admin/schemes/new')}><Plus /> New scheme</Button>
          </Can>
        }
      />
      <FilterBar>
        <SearchBar className="sm:w-64" placeholder="Name or code" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ...Object.entries(SCHEME_STATUS).map(([k, m]) => [k, m.label] as [string, string])]} />
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(s) => navigate(`/admin/schemes/${s.id}`)} empty="No schemes yet" caption="Schemes" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
