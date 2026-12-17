import { OrderOnlinePayments } from '../components/order-online-payments';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Timeline } from '@/components/common/timeline';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { ORDER_PAYMENT_STATUS, ORDER_STATUS, PAYMENT_METHOD_LABEL } from '@/constants/status';
import { useCan } from '@/routes/guards';
import type { Order, OrderStatus } from '@/types/api';
import { formatDateTime, maskMobile } from '@/utils/format';
import { useAdminGet, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  CONFIRMED: 'Confirm order',
  PROCESSING: 'Start processing',
  READY_FOR_PICKUP: 'Mark ready for pickup',
  SHIPPED: 'Mark shipped',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel order',
  RETURN_REQUESTED: 'Record return request',
  RETURNED: 'Mark returned',
};

export default function AdminOrderDetailPage() {
  const { id } = useParams();
  const q = useAdminGet<Order>('order', `/admin/orders/${id}`);
  const can = useCan();
  const [next, setNext] = useState<OrderStatus | null>(null);
  const [paying, setPaying] = useState<'PAID' | 'REFUNDED' | null>(null);
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  const actions = (o.nextStatuses ?? []).filter((s) => !(s === 'READY_FOR_PICKUP' && o.fulfilment !== 'PICKUP') && !(s === 'SHIPPED' && o.fulfilment !== 'DELIVERY'));

  return (
    <>
      <PageHeader
        back="/admin/orders"
        eyebrow={`Placed ${formatDateTime(o.placedAt)}`}
        title={`Order ${o.orderNumber}`}
        actions={
          <>
            <StatusBadge status={o.status} map={ORDER_STATUS} />
            <StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} />
          </>
        }
      />
      {can('orders.update') && (actions.length > 0 || o.paymentStatus !== 'REFUNDED') && (
        <Card className="mb-6 flex flex-wrap items-center gap-2 p-4">
          <span className="mr-2 text-sm font-semibold text-ink">Next step:</span>
          {actions.filter((s) => s !== 'CANCELLED').map((s) => (
            <Button key={s} size="sm" onClick={() => setNext(s)} variant={s === 'DELIVERED' && o.paymentStatus !== 'PAID' ? 'outline' : 'primary'}>{ACTION_LABEL[s]}</Button>
          ))}
          {o.paymentMode !== 'ONLINE' && can('payments.record') && o.paymentStatus === 'PENDING' && !['CANCELLED', 'RETURNED'].includes(o.status) && <Button size="sm" variant="gold" onClick={() => setPaying('PAID')}>Record payment</Button>}
          {o.paymentMode !== 'ONLINE' && can('payments.refund') && o.paymentStatus === 'PAID' && ['CANCELLED', 'RETURNED', 'RETURN_REQUESTED'].includes(o.status) && <Button size="sm" variant="outline" onClick={() => setPaying('REFUNDED')}>Mark refunded</Button>}
          {actions.includes('CANCELLED') && <Button size="sm" variant="danger-outline" className="ml-auto" onClick={() => setNext('CANCELLED')}>Cancel order</Button>}
          {actions.includes('DELIVERED') && o.paymentStatus !== 'PAID' && <p className="w-full text-xs text-muted">Record the payment before handing over the jewellery.</p>}
        </Card>
      )}
      {o.paymentMode === 'ONLINE' && <OrderOnlinePayments order={o} />}
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <section>
            <SectionHeading title="Products" />
            <Card className="divide-y divide-line">
              {o.items.map((i) => (
                <div key={i.id} className="flex gap-4 p-4">
                  <Link to={`/admin/products/${i.productId}`} className="size-16 shrink-0 overflow-hidden rounded-md bg-surface-2">{i.imageUrl && <img src={i.imageUrl} alt="" className="size-full object-cover" />}</Link>
                  <div className="min-w-0 flex-1">
                    <Link to={`/admin/products/${i.productId}`} className="font-semibold text-ink hover:underline">{i.name}</Link>
                    <p className="text-xs text-muted">{[i.variantName, i.purity, i.netWeight && `${Number(i.netWeight)} g`].filter(Boolean).join(' · ')} · <span className="font-mono">{i.sku}</span></p>
                    <p className="mt-1 text-xs text-muted">{i.quantity} × <Amount value={i.unitPrice} className="font-medium" />{Number(i.discount) > 0 && <> − offer <Amount value={i.discount} className="font-medium" /></>}</p>
                  </div>
                  <Amount value={i.lineTotal} className="text-ink" />
                </div>
              ))}
              <dl className="px-4">
                <InfoRow label="Subtotal" value={<Amount value={o.subtotal} />} />
                {Number(o.discountTotal) - Number(o.couponDiscount ?? 0) > 0 && <InfoRow label="Offers" value={<Amount value={(Number(o.discountTotal) - Number(o.couponDiscount ?? 0)).toFixed(2)} sign="−" />} />}
              {o.couponCode && <InfoRow label={`Coupon ${o.couponCode}`} value={<Amount value={o.couponDiscount ?? '0'} sign="−" />} />}
                <InfoRow label="Total" value={<Amount value={o.total} />} strong />
              </dl>
            </Card>
          </section>
          <section>
            <SectionHeading title="Status history" />
            <Card className="p-5">
              <Timeline
                items={(o.statusHistory ?? []).map((h) => ({
                  id: h.id,
                  state: 'done' as const,
                  title: ORDER_STATUS[h.toStatus]?.label ?? h.toStatus,
                  meta: [h.actorName && `${h.actorName} (${h.actorType === 'USER' ? 'staff' : 'customer'})`, h.note].filter(Boolean).join(' · '),
                  aside: <span className="text-xs text-muted">{formatDateTime(h.createdAt)}</span>,
                }))}
              />
            </Card>
          </section>
        </div>
        <aside className="space-y-4">
          <Card className="p-5">
            <h3 className="font-display text-lg font-semibold text-ink">Customer</h3>
            {o.customer && (
              <p className="mt-2 text-sm">
                <Link to={`/admin/customers/${o.customer.id}`} className="font-semibold text-ink hover:underline">{o.customer.fullName}</Link>
                <span className="block font-mono text-xs text-muted">{o.customer.customerCode} · {maskMobile(o.customer.mobile)}</span>
              </p>
            )}
            {o.customerNotes && <p className="mt-3 rounded-md bg-surface-2 p-3 text-sm text-ink-2">“{o.customerNotes}”</p>}
          </Card>
          <Card className="p-5">
            <h3 className="font-display text-lg font-semibold text-ink">{o.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'}</h3>
            {o.fulfilment === 'PICKUP' ? (
              <p className="mt-2 text-sm text-ink-2">{o.branch?.name ?? '—'}</p>
            ) : o.address ? (
              <p className="mt-2 text-sm text-ink-2">
                {o.address.fullName} · {o.address.mobile}
                <br />
                {[o.address.line1, o.address.line2, o.address.landmark, `${o.address.city}, ${o.address.state} ${o.address.pincode}`].filter(Boolean).join(', ')}
              </p>
            ) : null}
          </Card>
          <Card className="p-5">
            <h3 className="font-display text-lg font-semibold text-ink">Payment</h3>
            <dl className="mt-1 divide-y divide-line">
              <InfoRow label="Mode" value={o.paymentMode === 'PAY_AT_STORE' ? 'Pay at showroom' : o.paymentMode} />
              <InfoRow label="Status" value={<StatusBadge status={o.paymentStatus} map={ORDER_PAYMENT_STATUS} />} />
              {o.paymentMethod && <InfoRow label="Method" value={PAYMENT_METHOD_LABEL[o.paymentMethod]} />}
              {o.paymentReference && <InfoRow label="Reference" value={<span className="font-mono text-xs">{o.paymentReference}</span>} />}
              {o.paidAt && <InfoRow label="Paid" value={formatDateTime(o.paidAt)} />}
            </dl>
          </Card>
          {o.cancelReason && <Card className="p-5 text-sm text-ink-2"><strong className="text-ink">Cancellation reason:</strong> {o.cancelReason}</Card>}
        </aside>
      </div>
      {next && <StatusDialog order={o} status={next} onClose={() => setNext(null)} />}
      {paying && <PaymentDialog order={o} status={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

function StatusDialog({ order, status, onClose }: { order: Order; status: OrderStatus; onClose: () => void }) {
  const [note, setNote] = useState('');
  const save = useAdminMutation<void>(() => ({ method: 'PATCH', url: `/admin/orders/${order.id}/status`, data: { status, note: note.trim() || undefined } }), {
    invalidate: ['order', 'orders', 'inventory', 'alerts'],
    success: 'Order updated — the customer has been notified',
  });
  const needsReason = status === 'CANCELLED';
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{ACTION_LABEL[status]}?</DialogTitle>
          <DialogDescription>
            {ORDER_STATUS[order.status].label} → {ORDER_STATUS[status].label}.
            {['CANCELLED', 'RETURNED'].includes(status) && ' Stock for these items will be returned to inventory.'}
          </DialogDescription>
        </DialogHeader>
        <FormField label={needsReason ? 'Reason' : 'Note'} required={needsReason} optional={!needsReason}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} placeholder={needsReason ? 'Why is the order being cancelled?' : 'Visible in the order history'} />
        </FormField>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button variant={status === 'CANCELLED' ? 'danger' : 'primary'} disabled={needsReason && note.trim().length < 3} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>
            {ACTION_LABEL[status]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ order, status, onClose }: { order: Order; status: 'PAID' | 'REFUNDED'; onClose: () => void }) {
  const [method, setMethod] = useState('UPI');
  const [reference, setReference] = useState('');
  const save = useAdminMutation<void>(() => ({ method: 'POST', url: `/admin/orders/${order.id}/payment`, data: { status, method: status === 'PAID' ? method : undefined, reference: reference.trim() || undefined } }), {
    invalidate: ['order', 'orders'],
    success: status === 'PAID' ? 'Payment recorded' : 'Marked as refunded',
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{status === 'PAID' ? 'Record payment' : 'Mark as refunded'}</DialogTitle>
          <DialogDescription>
            <Amount value={order.total} className="text-ink" /> for order {order.orderNumber}. This is recorded in the audit log under your name.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {status === 'PAID' && (
            <FormField label="Paid by">
              <SimpleSelect label="Method" value={method} onChange={setMethod} options={Object.entries(PAYMENT_METHOD_LABEL).map(([k, l]) => [k, l] as [string, string])} className="w-full" />
            </FormField>
          )}
          <FormField label="Reference" optional hint="Invoice number, POS slip or UPI reference">
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
