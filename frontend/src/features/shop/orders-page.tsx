import { ChevronRight, Package } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { PageHeader } from '@/components/common/page';
import { FilterChips } from '@/components/common/search-filter';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { ORDER_PAYMENT_STATUS, ORDER_STATUS } from '@/constants/status';
import { useFeature } from '@/features/app-config/api';
import { useListParams } from '@/hooks/use-list-params';
import { formatDate } from '@/utils/format';
import { useMyOrders } from './api';

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'PLACED', label: 'Placed' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'READY_FOR_PICKUP', label: 'Ready' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export default function OrdersPage() {
  const { values, set } = useListParams<{ status: string }>({ status: 'ALL' });
  const q = useMyOrders(values.status === 'ALL' ? undefined : values.status);
  const shop = useFeature('shop');
  const orders = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <>
      <PageHeader eyebrow="Shopping" title="My orders" />
      <FilterChips label="Order status" className="mb-6" options={FILTERS} value={values.status} onChange={(v) => set({ status: v })} />
      {q.isPending ? (
        <ListSkeleton rows={4} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : orders.length === 0 ? (
        <EmptyState icon={Package} title="No orders yet" description="Orders you place in the shop will appear here." action={shop ? <Button asChild><Link to="/shop">Start shopping</Link></Button> : undefined} />
      ) : (
        <ul className="space-y-3">
          {orders.map((o) => (
            <li key={o.id}>
              <Link to={`/orders/${o.id}`} className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 shadow-soft transition-shadow hover:shadow-lift">
                <span className="flex -space-x-3">
                  {o.items.slice(0, 3).map((i, k) => (
                    <span key={k} className="size-12 overflow-hidden rounded-lg border-2 border-surface bg-surface-2">
                      {i.imageUrl && <img src={i.imageUrl} alt="" className="size-full object-cover" />}
                    </span>
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">{o.orderNumber}</span>
                    <StatusBadge status={o.status} map={ORDER_STATUS} />
                    <StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} />
                  </span>
                  <span className="mt-1 block truncate text-sm text-ink-2">{o.items.map((i) => i.name).join(', ')}</span>
                  <span className="text-xs text-muted">{formatDate(o.placedAt)} · {o.itemCount} item{o.itemCount === 1 ? '' : 's'}</span>
                </span>
                <Amount value={o.total} className="text-ink" />
                <ChevronRight className="size-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && (
        <div className="mt-6 flex justify-center">
          <Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>Load more</Button>
        </div>
      )}
    </>
  );
}
