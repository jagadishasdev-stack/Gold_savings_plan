import type { LucideIcon } from 'lucide-react';
import { AlertCircle, Inbox, RefreshCw, WifiOff } from 'lucide-react';
import { ApiError, GENERIC_ERROR } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/utils/cn';

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-14 text-center', className)}>
      <div className="relative mb-5 flex size-16 items-center justify-center rounded-full border border-line bg-surface-2">
        <span className="absolute inset-1.5 rounded-full border border-brand/25" aria-hidden />
        <Icon className="size-6 text-brand-ink" strokeWidth={1.5} />
      </div>
      <p className="font-display text-xl font-semibold text-ink">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry, className, compact }: { error?: unknown; onRetry?: () => void; className?: string; compact?: boolean }) {
  const network = error instanceof ApiError && error.isNetwork;
  const message = error instanceof ApiError && !network && error.status < 500 ? error.message : GENERIC_ERROR;
  const Icon = network ? WifiOff : AlertCircle;
  return (
    <div role="alert" className={cn('flex flex-col items-center justify-center text-center', compact ? 'px-4 py-6' : 'px-6 py-14', className)}>
      <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-danger-soft">
        <Icon className="size-6 text-danger" strokeWidth={1.6} />
      </div>
      <p className="font-display text-xl font-semibold text-ink">{network ? 'You appear to be offline' : 'Unable to load'}</p>
      <p className="mt-1.5 max-w-sm text-sm text-muted">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw /> Try again
        </Button>
      )}
    </div>
  );
}

export function ListSkeleton({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn('space-y-3', className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
          <Skeleton className="size-11 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

export function CardSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('rounded-xl border border-line bg-surface p-6', className)} aria-busy="true" aria-label="Loading">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-9 w-40" />
      <Skeleton className="mt-6 h-2 w-full" />
      <div className="mt-6 grid grid-cols-3 gap-4">
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
        <Skeleton className="h-10" />
      </div>
    </div>
  );
}
