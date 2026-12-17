import { Inbox } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/utils/cn';
import { EmptyState, ErrorState } from './states';

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
  hideOnMobile?: boolean;
}

/**
 * Admin data table: semantic table markup, skeleton rows while loading,
 * empty / error states, and keyboard-accessible clickable rows.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  loading,
  error,
  onRetry,
  onRowClick,
  empty = 'No records found',
  emptyDescription,
  dim,
  caption,
}: {
  columns: Column<T>[];
  rows?: T[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  empty?: string;
  emptyDescription?: string;
  dim?: boolean;
  caption?: string;
}) {
  if (error) return <div className="rounded-xl border border-line bg-surface"><ErrorState error={error} onRetry={onRetry} /></div>;
  return (
    <div className={cn('overflow-hidden rounded-xl border border-line bg-surface shadow-soft transition-opacity', dim && 'opacity-60')}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-line bg-surface-2/60">
              {columns.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={cn('whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted', c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left', c.className)}
                >
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading && !rows
              ? Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-4">
                        <Skeleton className="h-4 w-full max-w-[140px]" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows?.map((row) => (
                  <tr
                    key={row.id}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onRowClick(row)) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    className={cn('transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-2/50 focus-visible:bg-surface-2/60 focus-visible:outline-none')}
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn('px-4 py-3.5 align-middle text-ink-2', c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left', c.className)}>
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && rows && rows.length === 0 && <EmptyState icon={Inbox} title={empty} description={emptyDescription} />}
    </div>
  );
}
