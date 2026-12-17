import { useState } from 'react';
import { FlaskConical, ShieldCheck } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { errorMessage } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { PaymentMethodPicker } from '@/components/domain/payment-method-picker';
import { Button } from '@/components/ui/button';
import type { PaymentMethod } from '@/types/api';
import { toast } from 'sonner';
import { usePayment, useSandboxComplete } from './api';

/**
 * Development-only gateway simulator. It does not mark anything paid itself:
 * the API emits an HMAC-signed webhook that goes through exactly the same
 * verification and settlement path as a real gateway. Disabled in production.
 */
export default function SandboxCheckoutPage() {
  const { paymentId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = usePayment(paymentId);
  const complete = useSandboxComplete();
  const [method, setMethod] = useState<PaymentMethod>((params.get('method') as PaymentMethod) || 'UPI');
  const welcome = params.get('welcome') === '1';

  const finish = async (outcome: 'success' | 'failure') => {
    try {
      await complete.mutateAsync({ paymentId: paymentId!, outcome, method });
    } catch (e) {
      toast.error(errorMessage(e));
    }
    navigate(`/payments/${paymentId}${welcome ? '?welcome=1' : ''}`, { replace: true });
  };

  if (q.isPending) return <CardSkeleton className="mx-auto max-w-md" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;

  return (
    <div className="mx-auto max-w-md">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
        <div className="flex items-center justify-between gap-3 bg-night px-6 py-4 text-on-night">
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4 text-brand-on-night" /> Test payment gateway
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-warning">
            <FlaskConical className="size-3" /> Sandbox
          </span>
        </div>
        <div className="p-6">
          <p className="eyebrow">Paying</p>
          <Amount value={p.amount} className="mt-1 block font-display text-[40px] text-ink" />
          <p className="mt-1 text-sm text-muted">
            {p.enrollment.schemeName} · Installment {p.installment.sequence} · Order <span className="font-mono text-xs">{p.checkout?.orderId}</span>
          </p>

          {p.status !== 'PENDING' ? (
            <p className="mt-6 rounded-lg bg-surface-2 p-4 text-sm text-muted">This checkout is no longer active.</p>
          ) : (
            <>
              <div className="mt-6">
                <PaymentMethodPicker methods={['UPI', 'CARD', 'NET_BANKING']} value={method} onChange={setMethod} />
              </div>
              <div className="mt-6 grid grid-cols-2 gap-3">
                <Button variant="danger-outline" onClick={() => void finish('failure')} disabled={complete.isPending}>
                  Simulate failure
                </Button>
                <Button variant="gold" onClick={() => void finish('success')} loading={complete.isPending}>
                  Pay now
                </Button>
              </div>
            </>
          )}
          <p className="mt-5 text-xs leading-relaxed text-muted">
            Development environment only. No money moves. The result is delivered to the API as a signed webhook and verified exactly like a real payment.
          </p>
        </div>
      </div>
    </div>
  );
}
