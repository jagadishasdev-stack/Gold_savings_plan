import { useState } from 'react';
import { Amount } from '@/components/common/amount';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { useCan } from '@/routes/guards';
import type { Order } from '@/types/api';
import { useAdminGet, useAdminMutation } from '../api';

type Capture = { id: string; amount: string; applied: boolean; requiresAttention: boolean; refundState: string };
export function OrderOnlinePayments({ order }: { order: Order }) {
  const q = useAdminGet<{ captures: Capture[] }>('order-payments', `/admin/orders/${order.id}/online-payments`);
  const can = useCan();
  const [reason, setReason] = useState('');
  const refund = useAdminMutation<string>((id) => ({ method: 'POST', url: `/admin/orders/${order.id}/online-payments/${id}/refund`, data: { reason } }), { invalidate: ['order-payments', 'order', 'orders'], success: 'Refund submitted to the payment gateway' });
  return <Card className="mb-6 space-y-3 p-4"><h2 className="font-semibold">Online payments</h2>
    {q.isPending && <p>Checking gateway status…</p>}{q.isError && <Button variant="outline" onClick={() => void q.refetch()}>Retry payment status</Button>}
    {q.data?.captures.length === 0 && <p className="text-sm text-muted">No captured online payment yet.</p>}
    {q.data?.captures.map(c => <div key={c.id} className="flex flex-wrap items-center gap-3 border-t border-line pt-3"><Amount value={c.amount} /><span className="text-sm">{c.requiresAttention ? 'Requires attention' : c.applied ? 'Applied to order' : 'Not applied'} · Refund: {c.refundState}</span>
      {can('orders.update', 'payments.refund') && c.refundState === 'NONE' && (!c.applied || ['CANCELLED','RETURNED','RETURN_REQUESTED'].includes(order.status)) && <Button disabled={reason.trim().length < 5} loading={refund.isPending} onClick={() => refund.mutate(c.id)}>Refund through gateway</Button>}
    </div>)}
    {can('orders.update', 'payments.refund') && <Input aria-label="Refund reason" placeholder="Reason for refund (at least 5 characters)" value={reason} maxLength={500} onChange={e => setReason(e.target.value)} />}
  </Card>;
}
