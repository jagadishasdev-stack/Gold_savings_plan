import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useQueryClient } from '@tanstack/react-query';
import { Clock3, RotateCcw, XCircle } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { InfoRow } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { PAYMENT_METHOD_LABEL } from '@/constants/status';
import { formatDateTime } from '@/utils/format';
import { usePayment } from './api';

function SuccessMark() {
  return (
    <svg viewBox="0 0 88 88" className="size-24" aria-hidden>
      <motion.circle cx="44" cy="44" r="40" fill="none" stroke="var(--brand)" strokeWidth="2" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }} />
      <motion.circle cx="44" cy="44" r="33" fill="var(--brand-soft)" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.35, type: 'spring', stiffness: 260, damping: 20 }} style={{ transformOrigin: '44px 44px' }} />
      <motion.path d="M29 45.5l10 10 20-22" fill="none" stroke="var(--brand-ink)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.6, duration: 0.5 }} />
    </svg>
  );
}

/** Shows the backend-verified outcome of a payment, polling while it is pending. */
export default function PaymentStatusPage() {
  const { paymentId } = useParams();
  const [params] = useSearchParams();
  const welcome = params.get('welcome') === '1';
  const qc = useQueryClient();
  const q = usePayment(paymentId, true);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 45_000);
    return () => clearTimeout(t);
  }, []);

  const status = q.data?.status;
  useEffect(() => {
    if (status === 'SUCCESS') {
      ['me', 'enrollments', 'transactions', 'ledger', 'notifications'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
    }
  }, [status, qc]);

  if (q.isPending) return <CardSkeleton className="mx-auto max-w-lg" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const p = q.data;

  return (
    <div className="mx-auto max-w-lg py-4 text-center">
      {p.status === 'SUCCESS' ? (
        <>
          <div className="flex justify-center">
            <SuccessMark />
          </div>
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
            <p className="eyebrow mt-6 text-brand-ink">{welcome ? 'Enrollment confirmed' : 'Payment successful'}</p>
            <h1 className="mt-2 font-display text-[38px] font-semibold leading-tight text-ink">{welcome ? `Welcome to ${p.enrollment.schemeName}` : 'Thank you'}</h1>
            <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted">
              {welcome ? 'Your first installment is confirmed and your savings journey has begun.' : `Installment ${p.installment.sequence} of ${p.enrollment.installmentCount} is paid.`}
            </p>
          </motion.div>
        </>
      ) : p.status === 'PENDING' || p.status === 'INITIATED' ? (
        <>
          <div className="mx-auto flex size-24 items-center justify-center">
            <span className="absolute size-20 animate-ping rounded-full border border-brand/30" />
            <Clock3 className="size-10 text-brand-ink" strokeWidth={1.4} />
          </div>
          <h1 className="mt-6 font-display text-[34px] font-semibold text-ink">Confirming your payment</h1>
          <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted" aria-live="polite">
            {slow
              ? 'This is taking longer than usual. If money was debited, it will be confirmed automatically — we will notify you. You can safely leave this page.'
              : 'We are confirming the payment with the bank. This usually takes a few seconds.'}
          </p>
        </>
      ) : (
        <>
          <XCircle className="mx-auto size-20 text-danger" strokeWidth={1.2} />
          <h1 className="mt-6 font-display text-[34px] font-semibold text-ink">{p.status === 'REFUNDED' ? 'Payment refunded' : 'Payment not completed'}</h1>
          <p className="mx-auto mt-2 max-w-sm text-[15px] text-muted">
            {p.status === 'CANCELLED'
              ? 'The checkout was not completed. No amount has been recorded against your installment.'
              : p.failureReason ?? 'The payment could not be completed. If any amount was debited, it will be refunded by your bank.'}
          </p>
        </>
      )}

      <div className="mt-8 rounded-xl border border-line bg-surface p-5 text-left shadow-soft">
        <div className="flex items-center justify-between">
          <span className="eyebrow">Amount</span>
          <Amount value={p.amount} className="font-display text-2xl text-ink" />
        </div>
        <dl className="mt-3 divide-y divide-line border-t border-line">
          <InfoRow label="Scheme" value={p.enrollment.schemeName} />
          <InfoRow label="Installment" value={`${p.installment.sequence} of ${p.enrollment.installmentCount}`} />
          {p.receiptNumber && <InfoRow label="Receipt" value={<span className="font-mono text-xs">{p.receiptNumber}</span>} />}
          {p.method && <InfoRow label="Method" value={PAYMENT_METHOD_LABEL[p.method]} />}
          <InfoRow label="Date" value={formatDateTime(p.paidAt ?? p.createdAt)} />
        </dl>
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        {p.status === 'SUCCESS' && (
          <Button asChild variant="outline" size="lg">
            <Link to={`/receipts/${p.id}`}>View receipt</Link>
          </Button>
        )}
        {(p.status === 'FAILED' || p.status === 'CANCELLED') && (
          <Button asChild variant="gold" size="lg">
            <Link to={`/checkout/${p.installment.id}`}>
              <RotateCcw /> Try again
            </Link>
          </Button>
        )}
        <Button asChild size="lg">
          <Link to={`/savings/${p.enrollment.id}`}>Go to my savings</Link>
        </Button>
      </div>
    </div>
  );
}
