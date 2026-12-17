import { useState } from 'react';
import { Download } from 'lucide-react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { download, request, staffApi } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { DataTable, type Column } from '@/components/common/data-table';
import { PageHeader } from '@/components/common/page';
import { Pagination } from '@/components/common/search-filter';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { EXPORT_STATUS } from '@/constants/status';
import { useListParams } from '@/hooks/use-list-params';
import { filenameFrom, saveBlob } from '@/utils/download';
import type { Paginated } from '@/types/api';
import { formatDateTime, formatNumber } from '@/utils/format';

interface ExportJob {
  id: string;
  reportType: string;
  format: 'CSV' | 'XLSX' | 'PDF';
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  params: Record<string, string>;
  fileName: string | null;
  rowCount: number | null;
  error: string | null;
  createdAt: string;
  completedAt: string | null;
}

/** Background exports requested by the signed-in user. Files are kept for 7 days. */
export default function ExportsPage() {
  const { page, set } = useListParams();
  const q = useQuery({
    queryKey: ['admin', 'exports', page],
    queryFn: () => request<Paginated<ExportJob>>(staffApi, { url: '/admin/exports', params: { page, limit: 20 } }),
    // Poll only while something is still being prepared.
    refetchInterval: (query) => (query.state.data?.items.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING') ? 3000 : false),
  });
  const [busy, setBusy] = useState<string | null>(null);

  const get = async (j: ExportJob) => {
    setBusy(j.id);
    try {
      const { blob, disposition } = await download(staffApi, `/admin/exports/${j.id}/download`);
      saveBlob(blob, filenameFrom(disposition, j.fileName ?? `${j.reportType}.${j.format.toLowerCase()}`));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const cols: Column<ExportJob>[] = [
    { key: 'd', header: 'Requested', cell: (j) => <span className="whitespace-nowrap">{formatDateTime(j.createdAt)}</span> },
    { key: 'r', header: 'Report', cell: (j) => <span className="font-semibold capitalize text-ink">{j.reportType.replace(/-/g, ' ')}</span> },
    { key: 'p', header: 'Filters', cell: (j) => <span className="text-xs text-muted">{Object.entries(j.params ?? {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${String(v).slice(0, 10)}`).join(' · ') || 'None'}</span> },
    { key: 'f', header: 'Format', cell: (j) => j.format },
    { key: 'n', header: 'Rows', align: 'right', cell: (j) => (j.rowCount === null ? '—' : formatNumber(j.rowCount)) },
    { key: 's', header: 'Status', cell: (j) => <span title={j.error ?? undefined}><StatusBadge status={j.status} map={EXPORT_STATUS} /></span> },
    { key: 'a', header: <span className="sr-only">Download</span>, cell: (j) => j.status === 'COMPLETED' && <Button size="sm" variant="outline" loading={busy === j.id} onClick={() => void get(j)}><Download /> Download</Button> },
  ];
  return (
    <>
      <PageHeader eyebrow="Reports" title="Downloads" description="Large exports are prepared in the background so you can keep working. Files are available for 7 days." />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} empty="No exports yet" emptyDescription="Use the Export button on any report, list or dashboard." caption="Exports" />
      {q.data && <Pagination page={page} totalPages={q.data.meta.totalPages} total={q.data.meta.total} onChange={(p) => set({ page: p })} />}
    </>
  );
}
