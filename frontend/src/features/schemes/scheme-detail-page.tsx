import { ArrowRight, BadgeCheck, CalendarDays, CircleAlert, Clock, Gift, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { InfoRow, SectionHeading } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionItem } from '@/components/ui/controls';
import type { Scheme } from '@/types/api';
import { formatDate, formatMoney } from '@/utils/format';
import { useScheme } from './api';

export default function SchemeDetailPage() {
  const { id } = useParams();
  const q = useScheme(id);
  if (q.isPending) return <CardSkeleton className="h-[480px]" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <Detail s={q.data} />;
}

function Detail({ s }: { s: Scheme }) {
  const unit = s.frequency === 'WEEKLY' ? 'week' : 'month';
  const join = s.availability.open;
  return (
    <div className="pb-24 lg:pb-0">
      <section className="relative -mx-4 -mt-6 overflow-hidden bg-night sm:mx-0 sm:mt-0 sm:rounded-2xl">
        {s.imageUrl && <img src={s.imageUrl} alt="" className="absolute inset-0 size-full object-cover opacity-60" />}
        <div className="absolute inset-0 bg-gradient-to-r from-night via-night/80 to-night/20" />
        <div className="relative px-6 py-12 text-on-night sm:px-10 sm:py-16">
          <Link to="/schemes" className="text-[13px] font-semibold text-on-night/70 hover:text-on-night">
            ← All schemes
          </Link>
          <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.28em] text-brand-on-night">
            {s.installmentCount} {unit}s · {s.code}
          </p>
          <h1 className="mt-3 max-w-xl font-display text-[40px] font-semibold leading-[1.05] sm:text-[56px]">{s.name}</h1>
          {s.tagline && <p className="mt-3 max-w-lg text-[17px] text-on-night/75">{s.tagline}</p>}
        </div>
      </section>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px]">
        <div className="space-y-12">
          <section aria-labelledby="overview">
            <SectionHeading eyebrow="Scheme overview" title={<span id="overview">How it works</span>} />
            <p className="text-[16px] leading-[1.75] text-ink-2">{s.description}</p>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Tile icon={CalendarDays} label={`${s.frequency === 'WEEKLY' ? 'Weekly' : 'Monthly'} installment`} value={formatMoney(s.installmentAmount)} />
              <Tile icon={Clock} label="Duration" value={`${s.installmentCount} ${unit}s`} />
              <Tile icon={ShieldCheck} label="Total contribution" value={formatMoney(s.totalContribution)} />
              <Tile icon={Gift} label="Scheme benefit" value={Number(s.projectedBenefit) > 0 ? formatMoney(s.projectedBenefit) : 'See below'} />
            </div>
            <p className="mt-3 text-xs text-muted">
              Figures shown for {formatMoney(s.installmentAmount)} / {unit}. You can choose any amount from {formatMoney(s.minInstallmentAmount)} to {formatMoney(s.maxInstallmentAmount)} in steps of{' '}
              {formatMoney(s.amountStep)} when you join.
            </p>
          </section>

          <section>
            <SectionHeading eyebrow="What you receive" title="Benefits" />
            <ul className="grid gap-3 sm:grid-cols-2">
              {s.benefits.map((b) => (
                <li key={b.title} className="rounded-xl border border-line bg-surface p-5">
                  <BadgeCheck className="size-5 text-brand-ink" strokeWidth={1.6} />
                  <p className="mt-3 font-semibold text-ink">{b.title}</p>
                  {b.description && <p className="mt-1 text-sm leading-relaxed text-muted">{b.description}</p>}
                </li>
              ))}
            </ul>
          </section>

          {s.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && (
            <section className="rounded-xl border border-brand/30 bg-brand-soft/40 p-5">
              <SectionHeading eyebrow="How your savings grow" title={`Gold accumulation · ${s.goldPurity?.replace('K', '')}K`} className="!mb-2" />
              <p className="leading-relaxed text-ink-2">Every payment is converted to gold at the rate published by the showroom at the moment you pay. That rate and the grams credited are printed on your receipt and never change, whatever the gold price does later.</p>
            </section>
          )}

          {s.eligibility && (
            <section>
              <SectionHeading eyebrow="Who can join" title="Eligibility" />
              <p className="leading-relaxed text-ink-2">{s.eligibility}</p>
            </section>
          )}

          {s.schedule && (
            <section>
              <SectionHeading eyebrow="If you join today" title="Payment schedule" />
              <div className="overflow-hidden rounded-xl border border-line bg-surface">
                <div className="grid grid-cols-3 border-b border-line bg-surface-2/60 px-5 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">
                  <span>Installment</span>
                  <span>Due date</span>
                  <span className="text-right">Amount</span>
                </div>
                <ol className="max-h-[360px] divide-y divide-line overflow-y-auto">
                  {s.schedule.map((r) => (
                    <li key={r.sequence} className="grid grid-cols-3 px-5 py-3 text-sm">
                      <span className="font-semibold text-ink">{String(r.sequence).padStart(2, '0')}</span>
                      <span className="text-ink-2">{formatDate(r.dueDate)}</span>
                      <Amount value={r.amount} className="text-right text-ink" />
                    </li>
                  ))}
                </ol>
                <div className="flex justify-between border-t border-line bg-surface-2/60 px-5 py-3 text-sm">
                  <span className="text-muted">Maturity date</span>
                  <span className="font-semibold text-ink">{formatDate(s.maturityDate)}</span>
                </div>
              </div>
            </section>
          )}

          <section>
            <SectionHeading eyebrow="Please read" title="Terms & Conditions" />
            <ol className="space-y-3">
              {s.terms?.map((t, i) => (
                <li key={i} className="flex gap-3 text-[15px] leading-relaxed text-ink-2">
                  <span className="mt-0.5 font-display text-lg font-semibold text-brand-ink">{i + 1}.</span>
                  <span>
                    {t.content}
                    {t.isImportant && <span className="ml-2 inline-flex rounded-full bg-brand-soft px-2 py-0.5 align-middle text-[10.5px] font-bold uppercase tracking-wider text-brand-ink">Important</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {!!s.faqs?.length && (
            <section>
              <SectionHeading eyebrow="Questions" title="FAQ" />
              <Accordion type="single" collapsible className="rounded-xl border border-line bg-surface px-5">
                {s.faqs.map((f, i) => (
                  <AccordionItem key={i} value={String(i)} title={f.question}>
                    {f.answer}
                  </AccordionItem>
                ))}
              </Accordion>
            </section>
          )}
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-28 rounded-xl border border-line bg-surface p-6 shadow-lift">
            <p className="eyebrow">Summary</p>
            <p className="mt-3 text-ink">
              <Amount value={s.installmentAmount} className="font-display text-[40px]" />
              <span className="text-muted"> / {unit}</span>
            </p>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              <InfoRow label="Duration" value={`${s.installmentCount} ${unit}s`} />
              <InfoRow label="Total contribution" value={<Amount value={s.totalContribution} />} />
              <InfoRow label="Scheme benefit" value={Number(s.projectedBenefit) > 0 ? <Amount value={s.projectedBenefit} /> : 'Non-cash'} />
              <InfoRow label="Maturity" value={formatDate(s.maturityDate)} strong />
            </dl>
            <JoinCta s={s} className="mt-6" />
          </div>
        </aside>
      </div>

      <div className="no-print fixed inset-x-0 bottom-16 z-30 border-t border-line bg-surface/95 p-4 backdrop-blur-xl lg:hidden">
        <JoinCta s={s} compact />
      </div>
      {!join && <span className="sr-only">{s.availability.reason}</span>}
    </div>
  );
}

function JoinCta({ s, className, compact }: { s: Scheme; className?: string; compact?: boolean }) {
  if (!s.availability.open) {
    return (
      <p className={`flex items-center gap-2 rounded-lg bg-surface-2 px-4 py-3 text-sm text-muted ${className ?? ''}`}>
        <CircleAlert className="size-4 shrink-0" /> {s.availability.reason}
      </p>
    );
  }
  return (
    <div className={className}>
      <Button asChild variant="gold" size="lg" block>
        <Link to={`/schemes/${s.id}/join`}>
          Join Scheme <ArrowRight />
        </Link>
      </Button>
      {!compact && <p className="mt-3 text-center text-xs text-muted">You will review every detail before confirming.</p>}
    </div>
  );
}

function Tile({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <Icon className="size-4 text-brand-ink" strokeWidth={1.7} />
      <p className="mt-3 text-xs text-muted">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold text-ink tabular">{value}</p>
    </div>
  );
}
