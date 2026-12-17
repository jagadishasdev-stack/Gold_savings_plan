import { useState } from 'react';
import { CheckCircle2, CircleAlert, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '@/api/errors';
import { Amount, AmountDisplay } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader } from '@/components/common/page';
import { DatePicker } from '@/components/common/search-filter';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBranding } from '@/hooks/use-branding';
import { formatDate, formatMoney } from '@/utils/format';
import { useRedemptionQuote, useRequestRedemption } from './api';

/** "Use savings": server-computed eligibility, benefit and conditions, then a request. */
export default function RedeemPage() {
  const { id } = useParams();
  const q = useRedemptionQuote(id);
  const request = useRequestRedemption();
  const { branches } = useBranding();
  const [branchId, setBranchId] = useState<string>();
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string>();

  if (q.isPending) return <CardSkeleton className="mx-auto max-w-3xl" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const quote = q.data;

  if (request.isSuccess) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title="Request submitted"
        description={`Your redemption request ${request.data.requestNumber} for ${quote.schemeName} is with our team. We will contact you to schedule your showroom visit.`}
        action={
          <Button asChild>
            <Link to={`/savings/${quote.enrollmentId}`}>Back to my plan</Link>
          </Button>
        }
      />
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const submit = async () => {
    setError(undefined);
    try {
      await request.mutateAsync({ enrollmentId: quote.enrollmentId, preferredBranchId: branchId, preferredDate: date || undefined, notes: notes || undefined });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back eyebrow={quote.enrollmentNumber} title="Use your savings" description={`Redeem ${quote.schemeName} towards a jewellery purchase at our showroom.`} />

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card className="p-6 sm:p-7">
          <p className="eyebrow">Available redemption amount</p>
          <AmountDisplay value={quote.eligibleAmount} size="xl" className="mt-2 text-ink" />
          {quote.isPremature && quote.canRedeem && <p className="mt-2 text-sm text-warning">Early redemption — scheme benefit not included.</p>}
          <dl className="mt-6 divide-y divide-line border-t border-line">
            <InfoRow label="Total contribution" value={<Amount value={quote.totalContribution} />} />
            <InfoRow
              label="Scheme benefit"
              value={
                Number(quote.benefitAmount) > 0 ? (
                  <Amount value={quote.benefitAmount} />
                ) : quote.isMatured ? (
                  'Not applicable'
                ) : Number(quote.projectedBenefit) > 0 ? (
                  `${formatMoney(quote.projectedBenefit)} at maturity`
                ) : (
                  'Non-cash'
                )
              }
            />
            <InfoRow label="Eligible amount" value={<Amount value={quote.eligibleAmount} />} strong />
            <InfoRow label="Installments paid" value={`${quote.paidInstallments} of ${quote.installmentCount}`} />
            <InfoRow label="Maturity date" value={formatDate(quote.maturityDate)} />
            <InfoRow label="Redeem by" value={formatDate(quote.redeemByDate)} />
          </dl>
        </Card>

        <Card className="p-6 sm:p-7">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <ShieldCheck className="size-4 text-brand-ink" /> Conditions
          </p>
          <ul className="mt-4 space-y-3">
            {quote.conditions.map((c, i) => (
              <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-ink-2">
                <span className="mt-2 size-1.5 shrink-0 rotate-45 bg-brand" aria-hidden />
                {c}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6 p-6 sm:p-7">
        {!quote.canRedeem ? (
          <div role="status" className="flex items-start gap-3 text-[15px] text-ink-2">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning" />
            <div>
              <p className="font-semibold text-ink">Redemption is not available yet</p>
              <ul className="mt-1 space-y-1 text-sm text-muted">
                {quote.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <>
            <h2 className="font-display text-2xl font-semibold text-ink">Request redemption</h2>
            <p className="mt-1 text-sm text-muted">Choose where and when you would like to visit. Our team will confirm with you.</p>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <FormField label="Showroom">
                <Select value={branchId} onValueChange={setBranchId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Your home showroom" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Preferred visit date" optional>
                <DatePicker min={today} value={date} onChange={(e) => setDate(e.target.value)} />
              </FormField>
              <FormField label="Notes for the showroom" optional className="sm:col-span-2">
                <Textarea maxLength={500} placeholder="E.g. looking for a pair of bangles" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </FormField>
            </div>
            {error && (
              <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
                {error}
              </p>
            )}
            <div className="mt-6 flex justify-end">
              <Button variant="gold" size="lg" onClick={() => void submit()} loading={request.isPending}>
                Submit redemption request
              </Button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
