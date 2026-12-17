import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { useBranding } from '@/hooks/use-branding';
import { loadRazorpay } from '@/features/payments/use-checkout';
import type { Order } from '@/types/api';

type Checkout = { provider: string; keyId?: string; orderId: string; amountPaise: number; currency: string };
export function OrderPayment({ order }: { order: Order }) {
  const [busy, setBusy] = useState(false);
  const [sandbox, setSandbox] = useState(false);
  const [error, setError] = useState('');
  const qc = useQueryClient();
  const { storeName } = useBranding();
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['order-payment', order.id] }); await qc.invalidateQueries({ queryKey: ['orders'] }); };
  const status = useQuery({ queryKey: ['order-payment', order.id], queryFn: async () => {
    const s = await request<{ paymentStatus: string }>(customerApi, { url: `/shop/orders/${order.id}/payment` });
    if (s.paymentStatus !== order.paymentStatus) void qc.invalidateQueries({ queryKey: ['orders'] });
    return s;
  }, enabled: order.paymentMode === 'ONLINE', refetchInterval: order.paymentStatus === 'PENDING' ? 5000 : false });
  const payable = order.paymentStatus === 'PENDING' && !['CANCELLED', 'RETURNED', 'RETURN_REQUESTED'].includes(order.status);
  async function pay() {
    setBusy(true); setError('');
    try {
      const c = await request<Checkout>(customerApi, { method: 'POST', url: `/shop/orders/${order.id}/pay` });
      await refresh();
      if (c.provider === 'sandbox') { setSandbox(true); return; }
      await loadRazorpay();
      new window.Razorpay!({ key: c.keyId, order_id: c.orderId, amount: c.amountPaise, currency: c.currency, name: storeName,
        handler: async (r: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          try { await request(customerApi, { method: 'POST', url: `/shop/orders/${order.id}/payment/verify`, data: { providerPaymentId: r.razorpay_payment_id, providerOrderId: r.razorpay_order_id, signature: r.razorpay_signature } }); }
          catch (e) { setError(errorMessage(e)); } finally { await refresh(); }
        }, modal: { ondismiss: () => { void refresh(); } },
      }).open();
    } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function simulate(outcome: 'success' | 'failure') {
    setBusy(true); setError('');
    try { await request(customerApi, { method: 'POST', url: `/shop/orders/${order.id}/payment/sandbox`, data: { outcome, method: 'UPI' } }); setSandbox(false); await refresh(); }
    catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  return <div className="mt-3 space-y-2">
    {payable && <Button block loading={busy} onClick={() => void pay()}>Pay online</Button>}
    {sandbox && payable && <div className="rounded-lg border border-line p-3"><p className="mb-2 text-sm">Development checkout — no money is charged.</p><div className="flex gap-2"><Button disabled={busy} onClick={() => void simulate('success')}>Simulate success</Button><Button disabled={busy} variant="outline" onClick={() => void simulate('failure')}>Simulate failure</Button></div></div>}
    {(error || status.error) && <p role="alert" className="text-sm text-danger">{error || errorMessage(status.error)}</p>}
  </div>;
}
