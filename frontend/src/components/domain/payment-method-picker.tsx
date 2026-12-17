import { Building2, CreditCard, Smartphone, Wallet } from 'lucide-react';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import type { PaymentMethod } from '@/types/api';
import { cn } from '@/utils/cn';

const META: Record<string, { icon: typeof Smartphone; hint: string }> = {
  UPI: { icon: Smartphone, hint: 'Google Pay, PhonePe, Paytm & any UPI app' },
  CARD: { icon: CreditCard, hint: 'Visa, Mastercard, RuPay debit & credit cards' },
  NET_BANKING: { icon: Building2, hint: 'All major Indian banks' },
  WALLET: { icon: Wallet, hint: 'Supported wallets' },
};

export function PaymentMethodPicker({ methods, value, onChange }: { methods: string[]; value: PaymentMethod; onChange: (m: PaymentMethod) => void }) {
  return (
    <div role="radiogroup" aria-label="Payment method" className="space-y-2.5">
      {methods.filter((m) => META[m]).map((m) => {
        const { icon: Icon, hint } = META[m];
        const active = value === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(m as PaymentMethod)}
            className={cn('flex w-full items-center gap-4 rounded-lg border p-4 text-left transition-all', active ? 'border-brand bg-brand-soft/50 ring-4 ring-brand/10' : 'border-line-strong bg-surface hover:border-brand/50')}
          >
            <span className={cn('flex size-11 items-center justify-center rounded-full', active ? 'bg-brand text-on-brand' : 'bg-surface-2 text-ink-2')}>
              <Icon className="size-5" strokeWidth={1.6} />
            </span>
            <span className="flex-1">
              <span className="block text-[15px] font-semibold text-ink">{PAYMENT_METHOD_LABEL[m]}</span>
              <span className="block text-[13px] text-muted">{hint}</span>
            </span>
            <span className={cn('flex size-5 items-center justify-center rounded-full border-2', active ? 'border-brand' : 'border-line-strong')} aria-hidden>
              {active && <span className="size-2.5 rounded-full bg-brand" />}
            </span>
          </button>
        );
      })}
    </div>
  );
}
