import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { CUSTOMER_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import type { AdminCustomer } from '@/types/api';
import { formatDate, maskMobile } from '@/utils/format';
import { useAdminList } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { CustomerFormDialog } from '../components/customer-dialogs';

export default function CustomersPage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const { values, page, set } = useListParams<{ status: string; branchId: string }>({ status: 'ALL', branchId: '' });
  const q = useAdminList<AdminCustomer>('customers', '/customers', {
    page,
    search: values.search,
    status: values.status === 'ALL' ? undefined : values.status,
    branchId: values.branchId || undefined,
  });

  const cols: Column<AdminCustomer>[] = [
    {
      key: 'n',
      header: 'Customer',
      cell: (c) => (
        <span className="flex items-center gap-3">
          <Avatar src={c.photoUrl} name={c.fullName} className="size-9" />
          <span>
            <span className="block font-semibold text-ink">{c.fullName}</span>
            <span className="block font-mono text-[11px] text-muted">{c.customerCode}</span>
          </span>
        </span>
      ),
    },
    { key: 'm', header: 'Mobile', cell: (c) => <span className="tabular">{maskMobile(c.mobile)}</span> },
    { key: 'b', header: 'Branch', cell: (c) => c.branch?.name ?? '—' },
    { key: 'p', header: 'Active plans', align: 'center', cell: (c) => c.activeEnrollments ?? 0 },
    { key: 's', header: 'Savings', align: 'right', cell: (c) => <Amount value={c.totalSaved ?? '0'} className="text-ink" /> },
    { key: 'j', header: 'Joined', cell: (c) => formatDate(c.createdAt) },
    { key: 'st', header: 'Status', cell: (c) => <StatusBadge status={c.status} map={CUSTOMER_STATUS} /> },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Members"
        title="Customers"
        actions={
          <Can perm="customers.create">
            <Button onClick={() => setCreating(true)}>
              <Plus /> New customer
            </Button>
          </Can>
        }
      />
      <FilterBar>
        <SearchBar className="sm:w-80" placeholder="Search name, mobile, customer ID" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Status" value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', 'All statuses'], ['ACTIVE', 'Active'], ['INACTIVE', 'Inactive'], ['BLOCKED', 'Blocked'], ['DELETION_REQUESTED', 'Deletion requested']]} />
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
      </FilterBar>
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} dim={q.isPlaceholderData} onRowClick={(c) => navigate(`/admin/customers/${c.id}`)} empty="No customers found" caption="Customers" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
      <CustomerFormDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}
