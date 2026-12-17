import { AlertTriangle, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { InfoRow, PageHeader } from '@/components/common/page';
import { EmptyState, ErrorState, ListSkeleton } from '@/components/common/states';
import { PriceTag } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { CartLine } from '@/types/api';
import { cn } from '@/utils/cn';
import { useCart, useRemoveCartItem, useUpdateCartItem } from './api';

export default function CartPage() {
  const q = useCart();
  return (
    <>
      <PageHeader eyebrow="Shopping" title="Your cart" />
      {q.isPending ? (
        <ListSkeleton rows={3} />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Your cart is empty"
          description="Browse our collections and add the pieces you love."
          action={<Button asChild><Link to="/shop">Continue shopping</Link></Button>}
        />
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <ul className="space-y-3">
            {q.data.items.map((l) => (
              <Line key={l.id} line={l} />
            ))}
          </ul>
          <aside>
            <Card className="sticky top-24 p-5 sm:p-6">
              <h2 className="font-display text-xl font-semibold text-ink">Order summary</h2>
              <dl className="mt-3 divide-y divide-line">
                <InfoRow label={`Items (${q.data.itemCount})`} value={<Amount value={q.data.subtotal} />} />
                {Number(q.data.discount) > 0 && <InfoRow label="Offers" value={<Amount value={q.data.discount} sign="−" className="text-success" />} />}
                <InfoRow label="Total" value={<Amount value={q.data.total} className="text-lg" />} strong />
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-muted">Prices follow today’s gold rate and are confirmed when you place the order. You pay at the showroom when you collect.</p>
              <Button asChild size="lg" block className="mt-5" disabled={q.data.itemCount === 0}>
                <Link to="/checkout">Checkout</Link>
              </Button>
              <Button asChild variant="ghost" block className="mt-2">
                <Link to="/shop">Continue shopping</Link>
              </Button>
            </Card>
          </aside>
        </div>
      )}
    </>
  );
}

function Line({ line }: { line: CartLine }) {
  const update = useUpdateCartItem();
  const remove = useRemoveCartItem();
  const busy = update.isPending || remove.isPending;
  const max = Math.min(line.stock || 1, 20);
  return (
    <li className={cn('flex gap-4 rounded-xl border border-line bg-surface p-4 shadow-soft', !line.available && 'border-warning/40')}>
      <Link to={`/shop/products/${line.product.id}`} className="size-24 shrink-0 overflow-hidden rounded-lg bg-surface-2">
        {line.product.imageUrl && <img src={line.product.imageUrl} alt="" className="size-full object-cover" />}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={`/shop/products/${line.product.id}`} className="font-display text-lg font-semibold leading-snug text-ink hover:underline">{line.product.name}</Link>
            <p className="text-xs text-muted">
              {[line.variant?.name, line.product.purity, line.product.netWeight && `${Number(line.product.netWeight)} g`, line.product.sku].filter(Boolean).join(' · ')}
            </p>
          </div>
          <Amount value={line.lineTotal} className="text-ink" />
        </div>
        <PriceTag pricing={line.pricing} size="sm" className="mt-1" />
        {line.message && (
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-warning">
            <AlertTriangle className="size-3.5" /> {line.message}
          </p>
        )}
        <div className="mt-auto flex items-center justify-between pt-3">
          <div className="flex items-center rounded-full border border-line-strong" role="group" aria-label={`Quantity of ${line.product.name}`}>
            <button type="button" className="flex size-9 items-center justify-center disabled:opacity-40" disabled={busy || line.quantity <= 1} onClick={() => update.mutate({ id: line.id, quantity: line.quantity - 1 })} aria-label="Decrease quantity">
              <Minus className="size-4" />
            </button>
            <span className="w-8 text-center text-sm font-semibold tabular" aria-live="polite">{line.quantity}</span>
            <button type="button" className="flex size-9 items-center justify-center disabled:opacity-40" disabled={busy || line.quantity >= max} onClick={() => update.mutate({ id: line.id, quantity: line.quantity + 1 })} aria-label="Increase quantity">
              <Plus className="size-4" />
            </button>
          </div>
          <Button variant="ghost" size="sm" onClick={() => remove.mutate(line.id)} disabled={busy}>
            <Trash2 /> Remove
          </Button>
        </div>
      </div>
    </li>
  );
}
