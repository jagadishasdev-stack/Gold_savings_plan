import { useMemo, useState } from 'react';
import { Bell, BellRing, CheckCheck, CircleAlert, CircleCheck, Gift, Megaphone, Package, Sparkles, Timer } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '@/components/common/page';
import { FilterChips } from '@/components/common/search-filter';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { NOTIFICATION_LABEL } from '@/constants/status';
import type { AppNotification } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatRelative } from '@/utils/format';
import { useMarkAllRead, useMarkRead, useNotifications } from './api';

const ICON = {
  PAYMENT_REMINDER: Timer,
  PAYMENT_SUCCESS: CircleCheck,
  PAYMENT_FAILURE: CircleAlert,
  SCHEME_UPDATE: BellRing,
  MATURITY_REMINDER: Sparkles,
  OFFER: Gift,
  ANNOUNCEMENT: Megaphone,
  ORDER_UPDATE: Package,
};

function target(n: AppNotification): string | null {
  // Admin campaigns and order updates carry an in-app deep link.
  if (n.data.link?.startsWith('/')) return n.data.link;
  if (n.data.paymentId && n.type === 'PAYMENT_SUCCESS') return `/receipts/${n.data.paymentId}`;
  if (n.data.installmentId && (n.type === 'PAYMENT_REMINDER' || n.type === 'PAYMENT_FAILURE')) return `/checkout/${n.data.installmentId}`;
  if (n.data.enrollmentId) return `/savings/${n.data.enrollmentId}`;
  if (n.type === 'OFFER') return '/';
  return null;
}

export default function NotificationsPage() {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const q = useNotifications(filter === 'unread');
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const navigate = useNavigate();
  const items = useMemo(() => q.data?.pages.flatMap((p) => p.items) ?? [], [q.data]);
  const unread = q.data?.pages[0]?.unreadCount ?? 0;

  const open = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
    const to = target(n);
    if (to) navigate(to);
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Inbox"
        title="Notifications"
        actions={
          unread > 0 && (
            <Button variant="outline" size="sm" onClick={() => markAll.mutate()} loading={markAll.isPending}>
              <CheckCheck /> Mark all read
            </Button>
          )
        }
      />
      <FilterChips label="Filter" className="mb-5" value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread', count: unread }]} />
      {q.isPending ? (
        <ListSkeleton />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon={Bell} title={filter === 'unread' ? "You're all caught up" : 'No notifications yet'} description="Payment reminders, receipts and scheme updates will appear here." />
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {items.map((n) => {
            const Icon = ICON[n.type] ?? Bell;
            return (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className={cn('flex w-full gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-2/60', !n.readAt && 'bg-brand-soft/30')}>
                  <span className={cn('flex size-10 shrink-0 items-center justify-center rounded-full', n.type === 'PAYMENT_FAILURE' ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand-ink')}>
                    <Icon className="size-[18px]" strokeWidth={1.7} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-3">
                      <span className={cn('text-[15px] text-ink', !n.readAt ? 'font-bold' : 'font-semibold')}>{n.title}</span>
                      <span className="shrink-0 text-xs text-muted">{formatRelative(n.createdAt)}</span>
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-ink-2">{n.body}</span>
                    {n.data.imageUrl && <img src={n.data.imageUrl} alt="" loading="lazy" className="mt-2 max-h-40 rounded-lg object-cover" />}
                    <span className="mt-1.5 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                      {NOTIFICATION_LABEL[n.type]}
                      {!n.readAt && (
                        <span className="inline-flex items-center gap-1 text-brand-ink">
                          <span className="size-1.5 rounded-full bg-brand" /> Unread
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="mt-5 text-center">
          <Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
