import { FlexibleContribution } from './flexible-contribution';
import { useState } from 'react';
import { BookOpenText, CalendarCheck2, Gift, ShoppingBag, XCircle } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Amount, AmountDisplay } from '@/components/common/amount';
import { ConfirmationDialog } from '@/components/common/confirm-dialog';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { ProgressRing } from '@/components/common/progress';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { InstallmentTimeline } from '@/components/domain/installment-timeline';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ENROLLMENT_STATUS, REDEMPTION_STATUS } from '@/constants/status';
import { useCancelRedemption, useMyRedemptions } from '@/features/redemption/api';
import type { Enrollment } from '@/types/api';
import { formatDate, formatDateTime, formatMoney } from '@/utils/format';
import { useCancelEnrollment, useEnrollment } from './api';

export default function EnrollmentDetailPage() {
  const { id } = useParams();
  const q = useEnrollment(id);
  if (q.isPending) return <CardSkeleton className="h-[420px]" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <Detail e={q.data} />;
}

function Detail({ e }: { e: Enrollment }) {
  const navigate = useNavigate();
  const next = e.summary.nextInstallment;
  const flexible=e.contributionModel==='FLEXIBLE_CONTRIBUTION';
  const cancel = useCancelEnrollment();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const canRedeem = ['ACTIVE', 'COMPLETED', 'MATURED'].includes(e.status) && Number(e.ledgerBalance) > 0;

  return (
    <>
      <PageHeader
        back="/savings"
        eyebrow={e.enrollmentNumber}
        title={e.scheme.name}
        actions={<StatusBadge status={e.status} map={ENROLLMENT_STATUS} className="h-7 px-3 text-xs" />}
      />

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col items-center gap-8 sm:flex-row sm:items-center">
            <ProgressRing value={e.summary.progressPercent} size={168} stroke={6} label={flexible?"Time to maturity":"Savings progress"}>
              <span className="font-display text-[44px] font-semibold leading-none text-ink tabular">{e.summary.progressPercent}%</span>
              <span className="mt-1 text-xs text-muted">{flexible?'of term elapsed':'complete'}</span>
            </ProgressRing>
            <div className="w-full flex-1">
              <p className="eyebrow">Total saved</p>
              <AmountDisplay value={e.ledgerBalance} size="lg" className="mt-2 text-ink" />
              {e.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && (
                <p className="mt-2 font-display text-xl text-brand-ink tabular">{Number(e.goldBalance ?? 0).toFixed(3)} g <span className="text-sm font-sans text-muted">{e.goldPurity?.replace('K', '')}K gold accumulated</span></p>
              )}
              <p className="mt-2 text-sm text-muted tabular">
                {flexible?`${e.paidInstallments} contributions`:`${e.paidInstallments} / ${e.installmentCount} installments`}
                {Number(e.benefitCredited) > 0 && <> · includes {formatMoney(e.benefitCredited)} benefit</>}
              </p>
            </div>
          </div>
          <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-line pt-6 sm:grid-cols-3">
            <Stat label="Next installment" value={next ? <Amount value={next.amount} /> : '—'} />
            <Stat label="Next due date" value={next ? <span className={next.isOverdue ? 'text-danger' : undefined}>{formatDate(next.dueDate)}</span> : '—'} />
            <Stat label="Maturity" value={formatDate(e.maturityDate)} />
            <Stat label={flexible?"First contribution":"Scheduled amount"} value={<Amount value={e.installmentAmount} />} />
            <Stat label={flexible?"Contributions paid":"Total contribution"} value={<Amount value={flexible?e.totalPaid:e.totalContribution} />} />
            <Stat label="Remaining" value={<Amount value={e.summary.remainingAmount} />} />
          </dl>
          {e.summary.overdueCount > 0 && (
            <p role="alert" className="mt-6 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
              {e.summary.overdueCount} installment{e.summary.overdueCount > 1 ? 's are' : ' is'} overdue ({formatMoney(e.summary.overdueAmount)}). Pay soon to keep your scheme benefit.
            </p>
          )}
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {next && (
              <Button asChild variant="gold" size="lg" className="flex-1">
                <Link to={`/checkout/${next.id}`}>Pay {formatMoney(next.amount)}</Link>
              </Button>
            )}
            <Button asChild variant="outline" size="lg" className="flex-1">
              <Link to={`/ledger?enrollmentId=${e.id}`}>
                <BookOpenText /> View ledger
              </Link>
            </Button>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                <Gift className="size-5" strokeWidth={1.6} />
              </span>
              <div>
                <p className="eyebrow">Accumulated benefit</p>
                <p className="mt-1 font-display text-2xl font-semibold text-ink">
                  {Number(e.benefitCredited) > 0 ? formatMoney(e.benefitCredited) : Number(e.summary.projectedBenefit) > 0 ? `${formatMoney(e.summary.projectedBenefit)} on completion` : 'Non-cash benefits'}
                </p>
                <ul className="mt-3 space-y-1.5 text-sm text-ink-2">
                  {e.benefitsSnapshot.map((b) => (
                    <li key={b.title}>· {b.title}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
          <Card className="p-6">
            <div className="flex items-start gap-4">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
                <ShoppingBag className="size-5" strokeWidth={1.6} />
              </span>
              <div className="flex-1">
                <p className="eyebrow">Jewellery purchase</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-2">
                  {e.status === 'MATURED' || e.status === 'COMPLETED'
                    ? 'Your plan is ready to be redeemed towards jewellery.'
                    : e.status === 'REDEEMED'
                      ? 'This plan has been redeemed. Thank you for saving with us.'
                      : `Your savings can be redeemed from ${formatDate(e.maturityDate)}${e.scheme.allowPrematureRedemption ? ', or earlier without the scheme benefit' : ''}.`}
                </p>
                {canRedeem && (
                  <Button variant="outline" size="sm" className="mt-4" onClick={() => navigate(`/savings/${e.id}/redeem`)}>
                    Check eligibility & redeem
                  </Button>
                )}
              </div>
            </div>
          </Card>
          <Card className="p-6">
            <dl className="divide-y divide-line">
              <InfoRow label="Start date" value={formatDate(e.startDate)} />
              <InfoRow label="Redeem by" value={formatDate(e.redeemByDate)} />
              <InfoRow label="Showroom" value={e.branch?.name ?? '—'} />
              <InfoRow label="Joined" value={formatDateTime(e.createdAt)} />
            </dl>
          </Card>
        </div>
      </div>

      {flexible&&['ACTIVE','PENDING_PAYMENT'].includes(e.status)&&new Date(e.maturityDate)>new Date()&&<FlexibleContribution enrollment={e}/>}
      <RedemptionRequests enrollmentId={e.id} />

      <section className="mt-10">
        <SectionHeading eyebrow={flexible?"History":"Schedule"} title={flexible?"Contributions":"Installments"} action={<span className="text-sm text-muted tabular">{e.paidInstallments} paid</span>} />
        <Card className="px-4 py-2 sm:px-6">
          <InstallmentTimeline
            installments={e.installments ?? []}
            action={(i) => (
              <Link to={`/checkout/${i.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline">
                <CalendarCheck2 className="size-3.5" /> Pay now
              </Link>
            )}
          />
        </Card>
      </section>

      {e.status === 'PENDING_PAYMENT' && e.paidInstallments === 0 && (
        <div className="mt-8 text-center">
          <Button variant="ghost" className="text-danger" onClick={() => setConfirmCancel(true)}>
            <XCircle /> Cancel this enrollment
          </Button>
          <ConfirmationDialog
            open={confirmCancel}
            onOpenChange={setConfirmCancel}
            title="Cancel enrollment?"
            description="No payment has been made on this plan. Cancelling removes it from your savings."
            tone="danger"
            confirmLabel="Cancel enrollment"
            loading={cancel.isPending}
            onConfirm={async () => {
              await cancel.mutateAsync({ id: e.id, reason: 'Cancelled by customer before first payment' });
              navigate('/savings');
            }}
          />
        </div>
      )}
    </>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-[15px] font-semibold text-ink">{value}</dd>
    </div>
  );
}

function RedemptionRequests({ enrollmentId }: { enrollmentId: string }) {
  const q = useMyRedemptions(enrollmentId);
  const cancel = useCancelRedemption();
  if (!q.data?.length) return null;
  return (
    <section className="mt-10">
      <SectionHeading eyebrow="Redemption" title="Your requests" />
      <div className="space-y-3">
        {q.data.map((r) => (
          <Card key={r.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-ink">
                {r.requestNumber} · <Amount value={r.eligibleAmount} />
              </p>
              <p className="text-[13px] text-muted">
                Requested {formatDateTime(r.createdAt)}
                {r.reviewNotes && ` · ${r.reviewNotes}`}
                {r.invoiceReference && ` · Invoice ${r.invoiceReference}`}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={r.status} map={REDEMPTION_STATUS} />
              {['REQUESTED', 'UNDER_REVIEW'].includes(r.status) && (
                <Button variant="ghost" size="sm" onClick={() => cancel.mutate(r.id)} loading={cancel.isPending}>
                  Cancel request
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
