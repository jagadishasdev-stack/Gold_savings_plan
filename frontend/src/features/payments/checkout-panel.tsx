import { useState } from 'react';
import { Lock } from 'lucide-react';
import { Amount } from '@/components/common/amount';
import { InfoRow } from '@/components/common/page';
import { PaymentMethodPicker } from '@/components/domain/payment-method-picker';
import { Button } from '@/components/ui/button';
import { useBranding } from '@/hooks/use-branding';
import type { PaymentMethod } from '@/types/api';
import { formatDate, formatMoney } from '@/utils/format';
import { useCheckout } from './use-checkout';

/** Method selection + pay button, shared by the join flow and installment payments. */
export function CheckoutPanel({
  installmentId,
  amount,
  schemeName,
  sequence,
  count,
  dueDate,
  welcome,
}: {
  installmentId: string;
  amount: string;
  schemeName: string;
  sequence: number;
  count: number;
  dueDate: string;
  welcome?: boolean;
}) {
  const { paymentMethods } = useBranding();
  const [method, setMethod] = useState<PaymentMethod>((paymentMethods[0] as PaymentMethod) ?? 'UPI');
  const { pay, isStarting } = useCheckout();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section aria-labelledby="method-title">
        <h2 id="method-title" className="mb-4 font-display text-2xl font-semibold text-ink">
          Choose a payment method
        </h2>
        <PaymentMethodPicker methods={paymentMethods} value={method} onChange={setMethod} />
      </section>
      <aside className="h-fit rounded-xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <p className="eyebrow">Amount payable</p>
        <Amount value={amount} className="mt-2 block font-display text-[40px] leading-none text-ink" />
        <dl className="mt-5 divide-y divide-line border-y border-line">
          <InfoRow label="Scheme" value={schemeName} />
          <InfoRow label="Installment" value={`${sequence} of ${count}`} />
          <InfoRow label="Due date" value={formatDate(dueDate)} />
        </dl>
        <Button variant="gold" size="lg" block className="mt-6" loading={isStarting} onClick={() => void pay(installmentId, method, { welcome })}>
          Pay {formatMoney(amount)}
        </Button>
        <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-muted">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          Payments are processed by a secure payment gateway. Your installment is marked paid only after the gateway confirms it.
        </p>
      </aside>
    </div>
  );
}
