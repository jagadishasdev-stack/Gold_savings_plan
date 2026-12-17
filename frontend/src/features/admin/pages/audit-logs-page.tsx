import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { useListParams } from '@/hooks/use-list-params';
import type { AuditLog } from '@/types/api';
import { useAdminGet, useAdminList } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { AuditTable } from '../components/tables';

const ENTITIES: [string, string][] = [['ALL', 'All entities'], ...['Payment', 'Installment', 'Enrollment', 'Customer', 'Scheme', 'GoldRate', 'RedemptionRequest', 'LedgerAdjustment', 'User', 'Role', 'Branch', 'Offer', 'Tenant', 'AppSetting', 'Document', 'Product', 'ProductCategory', 'ProductCollection', 'Inventory', 'Order', 'Banner', 'AppFeature', 'AppNavigation', 'HomepageSection', 'NotificationCampaign', 'SupportRequest', 'Upload', 'Report', 'ReportExport'].map((e) => [e, e] as [string, string])];

export default function AuditLogsPage() {
  const { values, page, set } = useListParams({ entityType: 'ALL', actorId: 'ALL', actorType: 'USER', from: '', to: '' });
  const actors = useAdminGet<{ actorId: string; actorName: string | null }[]>('audit-actors', '/audit-logs/actors');
  const q = useAdminList<AuditLog>('audit', '/audit-logs', { page, search: values.search, actorId: values.actorId === 'ALL' ? undefined : values.actorId, actorType: values.actorType === 'ALL' ? undefined : values.actorType, entityType: values.entityType === 'ALL' ? undefined : values.entityType, from: values.from ? `${values.from}T00:00:00+05:30` : undefined, to: values.to ? `${values.to}T23:59:59.999+05:30` : undefined, limit: 25 });
  return (
    <>
      <PageHeader eyebrow="Administration" title="Admin activity" description="See which admin changed each record and when. Select an entry to inspect its before and after values. All times and date filters use IST." />
      <FilterBar>
        <SearchBar className="sm:w-72" placeholder="Action, actor or entity ID" value={values.search} onChange={(v) => set({ search: v })} />
        <SimpleSelect label="Admin" value={values.actorId} onChange={(v) => set({ actorId: v, actorType: v === 'ALL' ? values.actorType : 'USER' })} options={[
          ['ALL', 'All admins'], ...(actors.data ?? []).map((a) => [a.actorId, `${a.actorName ?? 'Unknown'} · ${a.actorId.slice(0, 8)}`] as [string, string]),
        ]} />
        <SimpleSelect label="Activity type" value={values.actorType} onChange={(v) => set({ actorType: v, actorId: 'ALL' })} options={[
          ['USER', 'Admin / staff activity'], ['ALL', 'All activity'], ['CUSTOMER', 'Customer activity'], ['SYSTEM', 'System activity'], ['WEBHOOK', 'Payment webhooks'],
        ]} />
        <SimpleSelect label="Entity" value={values.entityType} onChange={(v) => set({ entityType: v })} options={ENTITIES} />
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
