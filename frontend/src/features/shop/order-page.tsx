import { OrderPayment } from './order-payment';
import { useState } from 'react';
import { CheckCircle2, Headset, MapPin, Store, Truck } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Timeline } from '@/components/common/timeline';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { ORDER_PAYMENT_STATUS, ORDER_STATUS, PAYMENT_METHOD_LABEL } from '@/constants/status';
import { useFeature } from '@/features/app-config/api';
import type { Order } from '@/types/api';
import { formatDate, formatDateTime } from '@/utils/format';
import { useCancelOrder, useMyOrder } from './api';

export default function OrderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useMyOrder(id);
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <OrderView o={q.data} justPlaced={params.get('placed') === '1'} />;
}

function OrderView({ o, justPlaced }: { o: Order; justPlaced: boolean }) {
  const [cancelling, setCancelling] = useState(false);
  const contact = useFeature('contactUs');
  return (
    <>
      <PageHeader back="/orders" eyebrow={`Placed ${formatDate(o.placedAt, 'long')}`} title={`Order ${o.orderNumber}`} actions={<><StatusBadge status={o.status} map={ORDER_STATUS} /><StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} /></>} />
      {justPlaced && (
        <div role="status" className="mb-6 flex items-start gap-3 rounded-xl border border-success/25 bg-success-soft px-5 py-4 text-sm text-success">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
          <span>
            <strong>Thank you! Your order has been placed.</strong> The showroom will confirm it shortly and we&apos;ll notify you when it is {o.fulfilment === 'PICKUP' ? 'ready for pickup' : 'on its way'}.
          </span>
        </div>
      )}
      <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-8">
          <section>
            <SectionHeading title="Items" />
            <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
              {o.items.map((i) => (
                <li key={i.id} className="flex gap-4 p-4">
                  <Link to={`/shop/products/${i.productId}`} className="size-20 shrink-0 overflow-hidden rounded-lg bg-surface-2">{i.imageUrl && <img src={i.imageUrl} alt="" className="size-full object-cover" />}</Link>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-ink">{i.name}</p>
                    <p className="text-xs text-muted">{[i.variantName, i.purity, i.netWeight && `${Number(i.netWeight)} g`, i.sku].filter(Boolean).join(' · ')}</p>
                    <p className="mt-1 text-xs text-muted">Qty {i.quantity} × <Amount value={i.unitPrice} className="font-medium" />{Number(i.discount) > 0 && <> · offer −<Amount value={i.discount} className="font-medium text-success" /></>}</p>
                  </div>
                  <Amount value={i.lineTotal} className="text-ink" />
                </li>
              ))}
            </ul>
          </section>
          <section>
            <SectionHeading title="Timeline" />
            <Card className="p-5">
              <Timeline
                items={(o.statusHistory ?? []).map((h, k, arr) => ({
                  id: h.id,
                  title: ORDER_STATUS[h.toStatus]?.label ?? h.toStatus,
                  meta: [h.note, h.actorName && `by ${h.actorName}`].filter(Boolean).join(' · ') || undefined,
                  aside: <span className="text-xs text-muted">{formatDateTime(h.createdAt)}</span>,
                  state: k === arr.length - 1 && !['DELIVERED', 'CANCELLED', 'RETURNED'].includes(h.toStatus) ? 'current' : 'done',
                }))}
              />
            </Card>
          </section>
        </div>
        <aside className="space-y-4">
          <Card className="p-5">
            <h2 className="font-display text-xl font-semibold text-ink">Payment</h2>
            <dl className="mt-2 divide-y divide-line">
              <InfoRow label="Subtotal" value={<Amount value={o.subtotal} />} />
              {Number(o.discountTotal) - Number(o.couponDiscount ?? 0) > 0 && <InfoRow label="Offers" value={<Amount value={(Number(o.discountTotal) - Number(o.couponDiscount ?? 0)).toFixed(2)} sign="−" className="text-success" />} />}
              {o.couponCode && <InfoRow label={`Coupon ${o.couponCode}`} value={<Amount value={o.couponDiscount ?? '0'} sign="−" className="text-success" />} />}
              <InfoRow label="Total" value={<Amount value={o.total} />} strong />
              <InfoRow label="Status" value={ORDER_PAYMENT_STATUS[o.paymentStatus]?.label} />
              {o.paymentMethod && <InfoRow label="Paid by" value={PAYMENT_METHOD_LABEL[o.paymentMethod]} />}
              {o.paidAt && <InfoRow label="Paid on" value={formatDate(o.paidAt)} />}
            </dl>
            <OrderPayment order={o} />
            {o.paymentStatus === 'PENDING' && o.paymentMode === 'PAY_AT_STORE' && <p className="mt-2 text-xs text-muted">You can also pay at the showroom.</p>}
          </Card>
          <Card className="p-5">
            <h2 className="flex items-center gap-2 font-display text-xl font-semibold text-ink">
              {o.fulfilment === 'PICKUP' ? <Store className="size-5 text-brand-ink" /> : <Truck className="size-5 text-brand-ink" />}
              {o.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'}
            </h2>
            {o.fulfilment === 'PICKUP' && o.branch ? (
              <p className="mt-2 text-sm text-ink-2">
                <span className="font-semibold text-ink">{o.branch.name}</span>
                <br />
                <MapPin className="mr-1 inline size-3.5 text-muted" />
                {o.branch.address}, {o.branch.city}
                {o.branch.openingHours && <span className="block text-xs text-muted">{o.branch.openingHours}</span>}
              </p>
            ) : o.address ? (
              <p className="mt-2 text-sm text-ink-2">
                {o.address.fullName} · {o.address.mobile}
                <br />
                {[o.address.line1, o.address.line2, o.address.landmark, `${o.address.city}, ${o.address.state} ${o.address.pincode}`].filter(Boolean).join(', ')}
              </p>
            ) : null}
          </Card>
          {o.cancelReason && <p className="rounded-lg bg-surface-2 p-3 text-sm text-muted">Cancelled: {o.cancelReason}</p>}
          <div className="flex flex-wrap gap-2">
            {o.canCancel && <Button variant="danger-outline" onClick={() => setCancelling(true)}>Cancel order</Button>}
            {contact !== false && (
              <Button asChild variant="outline">
                <Link to={`/profile/contact?subject=${encodeURIComponent(`Order ${o.orderNumber}`)}`}>
                  <Headset /> Get help
                </Link>
              </Button>
            )}
          </div>
        </aside>
      </div>
      {cancelling && <CancelDialog order={o} onClose={() => setCancelling(false)} />}
    </>
  );
}

function CancelDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const cancel = useCancelOrder(order.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Cancel order?</DialogTitle>
          <DialogDescription>The reserved pieces will be released. This cannot be undone.</DialogDescription>
        </DialogHeader>
        <FormField label="Reason" required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 500))} rows={3} placeholder="Tell us why you are cancelling" />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Keep order</Button>
          <Button variant="danger" disabled={reason.trim().length < 3} loading={cancel.isPending} onClick={async () => { await cancel.mutateAsync(reason.trim()); onClose(); }}>
            Cancel order
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
