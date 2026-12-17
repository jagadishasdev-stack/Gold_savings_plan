import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, FileSpreadsheet, FileText, Sheet } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cleanParams, request, staffApi } from '@/api/client';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useCan } from '@/routes/guards';

type Format = 'CSV' | 'XLSX' | 'PDF';

/**
 * Queues a background export (so large reports never block the browser). The
 * file appears under Reports → Downloads when ready.
 */
export function ExportButton({ reportType, params = {}, formats = ['CSV', 'XLSX', 'PDF'], size = 'md' }: { reportType: string; params?: Record<string, string | undefined>; formats?: Format[]; size?: 'sm' | 'md' }) {
  const can = useCan();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const queue = useMutation({
    mutationFn: (format: Format) => request<{ id: string }>(staffApi, { method: 'POST', url: '/admin/exports', data: { reportType, format, params: cleanParams(params) } }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'exports'] });
      toast.success('Export started', { description: 'It will be ready in Downloads in a moment.', action: { label: 'Open Downloads', onClick: () => navigate('/admin/reports/exports') } });
    },
  });
  if (!can('reports.export')) return null;
  const icon = { CSV: FileText, XLSX: FileSpreadsheet, PDF: Sheet };
  const label = { CSV: 'CSV', XLSX: 'Excel (.xlsx)', PDF: 'PDF' };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size={size} loading={queue.isPending}>
          <Download /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel><p className="text-xs text-muted">Current filters are applied</p></DropdownMenuLabel>
        <DropdownMenuSeparator />
        {formats.map((f) => {
          const Icon = icon[f];
          return (
            <DropdownMenuItem key={f} onSelect={() => queue.mutate(f)}>
              <Icon /> {label[f]}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
