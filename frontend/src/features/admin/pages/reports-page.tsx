import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { download, staffApi, cleanParams } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { DataTable } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { DatePicker, FilterBar, Pagination, SearchBar } from '@/components/common/search-filter';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { Button } from '@/components/ui/button';
import { useListParams } from '@/hooks/use-list-params';
import { Can } from '@/routes/guards';
import type { ReportResult } from '@/types/api';
import { cn } from '@/utils/cn';
import { filenameFrom, saveBlob } from '@/utils/download';
import { useAdminGet } from '../api';
import { BranchFilter, SimpleSelect } from '../components/branch-select';
import { ExportButton } from '../components/export-button';
import { useSchemeOptions } from './enrollments-page';

const REPORTS: [string, string][] = [
  ['collections', 'Collection report'], ['payments', 'Payment report'], ['pending-payments', 'Pending payment report'], ['installments', 'Installment report'],
  ['enrollments', 'Individual savings'], ['ledger', 'Ledger report'], ['monthly', 'Monthly report'],
  ['customers', 'Customer report'], ['schemes', 'Scheme enrollment report'], ['redemptions', 'Redemption report'], ['branches', 'Branch performance'], ['gold-rates', 'Gold rate report'],
  ['family-groups', 'Family savings'], ['family-contributions', 'Family contributions'], ['family-members', 'Family members'], ['family-rewards', 'Family rewards'], ['gold-accumulation', 'Gold accumulation'],
  ['orders', 'Order & ecommerce sales'], ['products', 'Product report'], ['inventory', 'Inventory report'], ['audit', 'Audit report'],
];
/** Optional status filter per report; values are sent as `status`. */
const STATUS_FILTERS: Record<string, string[]> = {
  enrollments: ['PENDING_PAYMENT', 'ACTIVE', 'COMPLETED', 'MATURED', 'REDEEMED', 'CANCELLED'],
  ledger: ['INSTALLMENT_PAYMENT', 'REFUND', 'ADJUSTMENT', 'BENEFIT_CREDIT', 'REDEMPTION'],
  'family-groups': ['ACTIVE', 'PAUSED', 'COMPLETED', 'CANCELLED', 'EXPIRED'],
  'family-members': ['ACTIVE', 'LEFT', 'REMOVED'],
  'family-rewards': ['EARNED', 'PENDING', 'APPROVED', 'PREPARED', 'DELIVERED', 'FULFILLED', 'EXPIRED', 'CANCELLED'],
};
const METHOD_REPORTS = ['collections', 'payments', 'orders'];

export default function ReportsPage() {
  const { values, page, set } = useListParams<{ type: string; from: string; to: string; branchId: string; schemeId: string; method: string; status: string }>({ type: 'collections', from: '', to: '', branchId: '', schemeId: 'ALL', method: 'ALL', status: 'ALL' });
  const allowed = useAdminGet<string[]>('report-types', '/admin/reports');
  const visible = REPORTS.filter(([k]) => !allowed.data || allowed.data.includes(k));
  const schemes = useSchemeOptions();
  const filters = { from: values.from || undefined, to: values.to || undefined, branchId: values.branchId && values.branchId !== 'ALL' ? values.branchId : undefined, schemeId: values.schemeId !== 'ALL' ? values.schemeId : undefined, method: values.method !== 'ALL' && METHOD_REPORTS.includes(values.type) ? values.method : undefined, status: values.status !== 'ALL' && STATUS_FILTERS[values.type] ? values.status : undefined };
  const q = useAdminGet<ReportResult>('report', `/admin/reports/${values.type}`, { ...filters, search: values.search, page, limit: 25 });
  const [exporting, setExporting] = useState(false);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { blob, disposition } = await download(staffApi, `/admin/reports/${values.type}/export`, cleanParams(filters));
      saveBlob(blob, filenameFrom(disposition, `${values.type}.csv`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Report center"
        description="Preview any report with filters, search and pagination. Quick CSV downloads here; large Excel or PDF files are prepared in the background under Downloads. Every export is audited."
        actions={
          <Can perm="reports.export">
            <Button variant="outline" onClick={() => void exportCsv()} loading={exporting}><FileSpreadsheet /> Quick CSV</Button>
            <ExportButton reportType={values.type} params={{ ...filters, search: values.search }} />
          </Can>
        }
      />
      <div className="scrollbar-none -mx-4 mb-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
        {visible.map(([k, l]) => (
          <button key={k} type="button" onClick={() => set({ type: k, status: undefined })} aria-pressed={values.type === k} className={cn('h-9 shrink-0 rounded-full border px-4 text-[13px] font-semibold transition-colors', values.type === k ? 'border-night bg-night text-on-night' : 'border-line-strong bg-surface text-ink-2 hover:border-brand/60')}>{l}</button>
        ))}
      </div>
      <FilterBar>
        <div className="flex items-center gap-2">
          <DatePicker size="sm" aria-label="From" value={values.from} onChange={(e) => set({ from: e.target.value })} />
          <span className="text-muted">–</span>
          <DatePicker size="sm" aria-label="To" value={values.to} onChange={(e) => set({ to: e.target.value })} />
        </div>
        <BranchFilter value={values.branchId} onChange={(v) => set({ branchId: v })} />
        <SimpleSelect label="Scheme" value={values.schemeId} onChange={(v) => set({ schemeId: v })} options={schemes} className="sm:w-52" />
        {STATUS_FILTERS[values.type] && (
          <SimpleSelect label={values.type === 'ledger' ? 'Entry type' : 'Status'} value={values.status} onChange={(v) => set({ status: v })} options={[['ALL', values.type === 'ledger' ? 'All entry types' : 'All statuses'], ...STATUS_FILTERS[values.type].map((x) => [x, x.replaceAll('_', ' ').toLowerCase()] as [string, string])]} />
        )}
        {METHOD_REPORTS.includes(values.type) && (
          <SimpleSelect label="Payment method" value={values.method} onChange={(v) => set({ method: v })} options={[['ALL', 'All methods'], ...Object.entries(PAYMENT_METHOD_LABEL).map(([k, l]) => [k, l] as [string, string])]} />
        )}
        <SearchBar className="sm:w-60" placeholder="Search" value={values.search} onChange={(v) => set({ search: v })} />
      </FilterBar>
      <DataTable
        columns={(q.data?.columns ?? []).map((c) => ({ key: c.key, header: c.label, cell: (r: Record<string, unknown>) => <span className="whitespace-nowrap">{String(r[c.key] ?? '')}</span> }))}
        rows={q.data?.items.map((r, i) => ({ ...r, id: String(i) }))}
        loading={q.isPending}
        error={q.error}
        onRetry={() => q.refetch()}
        dim={q.isFetching}
        empty="No rows for these filters"
        caption={q.data?.title}
      />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
