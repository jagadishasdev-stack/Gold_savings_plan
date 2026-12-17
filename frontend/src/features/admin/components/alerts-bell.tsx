import { useQuery } from '@tanstack/react-query';
import { AlertOctagon, AlertTriangle, Bell, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { request, staffApi } from '@/api/client';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/utils/cn';
import { formatRelative } from '@/utils/format';

export interface AdminAlert {
  key: string;
  severity: 'critical' | 'warning' | 'info';
  title: string;
  message: string;
  count: number;
  url: string;
  since?: string | null;
}

export function useAdminAlerts() {
  return useQuery({
    queryKey: ['admin', 'alerts'],
    queryFn: () => request<{ alerts: AdminAlert[]; total: number; generatedAt: string }>(staffApi, { url: '/admin/alerts' }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

const ICON = { critical: AlertOctagon, warning: AlertTriangle, info: Info };
const TONE = { critical: 'text-danger bg-danger-soft', warning: 'text-warning bg-warning-soft', info: 'text-brand-ink bg-brand-soft' };

/** Admin notification centre: payment failures, overdue installments, new orders, low stock, support, system errors. */
export function AlertsBell() {
  const q = useAdminAlerts();
  const alerts = q.data?.alerts ?? [];
  const critical = alerts.some((a) => a.severity === 'critical');
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="relative flex size-10 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-2" aria-label={alerts.length ? `Alerts (${alerts.length})` : 'Alerts'}>
        <Bell className="size-5" strokeWidth={1.6} />
        {alerts.length > 0 && (
          <span className={cn('absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-4 text-white', critical ? 'bg-danger' : 'bg-brand')} aria-hidden>
            {alerts.length}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[360px] max-w-[calc(100vw-2rem)]">
        <DropdownMenuLabel>
          <p className="text-sm font-semibold text-ink">Alerts</p>
          <p className="text-xs text-muted">{q.data ? `Updated ${formatRelative(q.data.generatedAt)}` : 'Loading…'}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {alerts.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted">All clear — nothing needs your attention.</p>
        ) : (
          alerts.map((a) => {
            const Icon = ICON[a.severity];
            return (
              <DropdownMenuItem key={a.key} asChild>
                <Link to={a.url} className="!items-start gap-3 !py-2.5">
                  <span className={cn('mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full', TONE[a.severity])}>
                    <Icon className="!size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-ink">{a.title}</span>
                    <span className="block whitespace-normal text-xs leading-snug text-muted">{a.message}</span>
                    {a.since && <span className="text-[11px] text-muted">Latest {formatRelative(a.since)}</span>}
                  </span>
                </Link>
              </DropdownMenuItem>
            );
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
