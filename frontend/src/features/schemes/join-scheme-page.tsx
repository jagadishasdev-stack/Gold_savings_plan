import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, BadgeCheck, Check, Info, PencilLine } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, errorMessage } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { InfoRow } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Accordion, AccordionItem, Checkbox } from '@/components/ui/controls';
import { AffixInput, Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { APP_CONFIG } from '@/config/app.config';
import { CheckoutPanel } from '@/features/payments/checkout-panel';
import { useMe, useUpdateMe } from '@/features/profile/api';
import { useBranding } from '@/hooks/use-branding';
import { useDebounce } from '@/hooks/use-utils';
import { profileSchema, type ProfileValues } from '@/schemas/auth.schema';
import type { Scheme } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatDate, formatMoney, maskMobile } from '@/utils/format';
import { useJoinScheme, useScheme, useSchemeQuote } from './api';

const STEPS = ['Select Scheme', 'Your Details', 'Review', 'Terms', 'Payment', 'Success'];

export default function JoinSchemePage() {
  const { id } = useParams();
  const q = useScheme(id);
  if (q.isPending) return <CardSkeleton className="mx-auto max-w-3xl" />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if(q.data.contributionModel==='FAMILY_SHARED')return <div className="space-y-4"><h1 className="font-display text-3xl">Save together with Family Gold</h1><p>This scheme is available through your showroom's family plans.</p><Button asChild><Link to="/family/new">Start a family plan</Link></Button></div>;
  if (!q.data.availability.open) return <ErrorState error={new ApiError(q.data.availability.reason ?? 'Enrollment closed', 422, 'SCHEME_NOT_OPEN')} />;
  return <>{q.data.contributionModel==='FLEXIBLE_CONTRIBUTION'&&<p className="mb-6 border border-line bg-surface p-4">Flexible savings: choose your first contribution below. You can add different amounts at any time before maturity. The figures shown cover this contribution only; future contributions and benefits depend on what you actually save.</p>}<JoinFlow scheme={q.data} onTermsChanged={() => q.refetch()} /></>;
}

function JoinFlow({ scheme, onTermsChanged }: { scheme: Scheme; onTermsChanged: () => void }) {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [amount, setAmount] = useState(String(Number(scheme.installmentAmount)));
  const [branchId, setBranchId] = useState<string>();
  const [agreed, setAgreed] = useState(false);
  const [enrollment, setEnrollment] = useState<{ id: string; firstInstallmentId: string; number: string }>();
  const [termsError, setTermsError] = useState<string>();
  const debounced = useDebounce(amount, 400);
  const quote = useSchemeQuote(scheme.id, debounced);
  const join = useJoinScheme();

  const amountError = quote.error instanceof ApiError ? quote.error.message : undefined;
  const quoteReady = !!quote.data && !amountError && debounced === amount && String(Number(quote.data.installmentAmount)) === amount;

  const go = (n: number) => {
    setStep(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const confirmEnrollment = async () => {
    setTermsError(undefined);
    try {
      const res = await join.mutateAsync({ schemeId: scheme.id, installmentAmount: amount, termsVersion: scheme.termsVersion, branchId });
      setEnrollment({ id: res.enrollment.id, firstInstallmentId: res.firstInstallmentId, number: res.enrollment.enrollmentNumber });
      go(4);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TERMS_CHANGED') {
        setAgreed(false);
        onTermsChanged();
      }
      setTermsError(errorMessage(e));
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8 flex items-center justify-between gap-4">
        <button type="button" onClick={() => (step === 0 || step >= 4 ? navigate(`/schemes/${scheme.id}`) : go(step - 1))} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-muted hover:text-ink">
          <ArrowLeft className="size-4" /> {step === 0 || step >= 4 ? 'Scheme details' : 'Back'}
        </button>
        <p className="text-[13px] text-muted">
          Step <span className="font-semibold text-ink">{step + 1}</span> of {STEPS.length}
        </p>
      </div>

      <Stepper step={step} />

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} className="mt-10">
          {step === 0 && (
            <StepShell title="Select your plan" subtitle={`${scheme.name} · ${scheme.installmentCount} ${scheme.frequency === 'WEEKLY' ? 'weeks' : 'months'}`}>
              <AmountChooser scheme={scheme} amount={amount} onChange={setAmount} error={amountError} />
              <QuoteSummary loading={quote.isFetching && !quoteReady} quote={quote.data} scheme={scheme} />
              <Footer>
                <Button size="lg" onClick={() => go(1)} disabled={!quoteReady}>
                  Continue <ArrowRight />
                </Button>
              </Footer>
            </StepShell>
          )}

          {step === 1 && (
            <StepShell title="Confirm your details" subtitle="These details appear on your receipts and statements.">
              <DetailsStep branchId={branchId} onBranch={setBranchId} onContinue={() => go(2)} />
            </StepShell>
          )}

          {step === 2 && quote.data && (
            <StepShell title="Review your scheme" subtitle="Please check everything before you continue.">
              <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
                <dl className="divide-y divide-line">
                  <InfoRow label="Scheme" value={scheme.name} strong />
                  <InfoRow label="Installment amount" value={<Amount value={quote.data.installmentAmount} />} strong />
                  <InfoRow label="Duration" value={`${scheme.installmentCount} ${scheme.frequency === 'WEEKLY' ? 'weeks' : 'months'}`} />
                  <InfoRow label="Total contribution" value={<Amount value={quote.data.totalContribution} />} strong />
                  <InfoRow label="Scheme benefit (on completion)" value={Number(quote.data.projectedBenefit) > 0 ? <Amount value={quote.data.projectedBenefit} /> : 'Non-cash benefits'} />
                  <InfoRow label="Start date" value={formatDate(quote.data.startDate)} />
                  <InfoRow label="Maturity date" value={formatDate(quote.data.maturityDate)} strong />
                </dl>
              </div>
              <div className="mt-5 rounded-xl border border-brand/30 bg-brand-soft/40 p-5">
                <p className="eyebrow text-brand-ink">Payment terms</p>
                <p className="mt-2 text-[15px] leading-relaxed text-ink-2">
                  Pay <strong className="text-ink">{formatMoney(quote.data.installmentAmount)}</strong> every {scheme.frequency === 'WEEKLY' ? 'week' : 'month'} for {scheme.installmentCount} installments. The first installment is paid today; the
                  next is due on <strong className="text-ink">{formatDate(quote.data.schedule[1]?.dueDate)}</strong>. Installments are paid in order, and a {scheme.gracePeriodDays}-day grace period applies to each due date.
                </p>
              </div>
              <Accordion type="single" collapsible className="mt-5 rounded-xl border border-line bg-surface px-5">
                <AccordionItem value="schedule" title="View full payment schedule">
                  <ol className="divide-y divide-line">
                    {quote.data.schedule.map((r) => (
                      <li key={r.sequence} className="flex justify-between py-2.5 text-sm">
                        <span className="text-ink-2">
                          {String(r.sequence).padStart(2, '0')} · {formatDate(r.dueDate)}
                        </span>
                        <Amount value={r.amount} />
                      </li>
                    ))}
                  </ol>
                </AccordionItem>
              </Accordion>
              <Footer>
                <Button size="lg" onClick={() => go(3)}>
                  Continue <ArrowRight />
                </Button>
              </Footer>
            </StepShell>
          )}

          {step === 3 && (
            <StepShell title="Terms & Conditions" subtitle="The terms below will be recorded against your enrollment.">
              <div className="rounded-xl border border-warning/30 bg-warning-soft/60 p-5">
                <p className="flex items-center gap-2 text-sm font-semibold text-warning">
                  <Info className="size-4" /> Important conditions
                </p>
                <ul className="mt-3 space-y-2.5">
                  {scheme.terms?.filter((t) => t.isImportant).map((t, i) => (
                    <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed text-ink">
                      <span className="mt-2 size-1.5 shrink-0 rotate-45 bg-warning" aria-hidden />
                      {t.content}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-5 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-5" tabIndex={0} aria-label="All terms">
                <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink-2 marker:font-semibold marker:text-brand-ink">
                  {scheme.terms?.map((t, i) => <li key={i}>{t.content}</li>)}
                </ol>
              </div>
              <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-line bg-surface p-4 transition-colors has-[[data-state=checked]]:border-brand">
                <Checkbox checked={agreed} onCheckedChange={(v) => setAgreed(v === true)} className="mt-0.5" aria-describedby="terms-note" />
                <span className="text-[15px] text-ink">
                  I agree to the Terms & Conditions
                  <span id="terms-note" className="mt-1 block text-[13px] text-muted">
                    I have reviewed the scheme, installment amount and schedule, and read the{' '}
                    <Link to="/profile/policies/terms" target="_blank" className="font-semibold text-brand-ink underline">
                      general terms
                    </Link>
                    .
                  </span>
                </span>
              </label>
              {termsError && (
                <p role="alert" className="mt-4 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
                  {termsError}
                </p>
              )}
              <Footer>
                <Button size="lg" onClick={() => void confirmEnrollment()} disabled={!agreed} loading={join.isPending}>
                  Agree & continue to payment <ArrowRight />
                </Button>
              </Footer>
            </StepShell>
          )}

          {step === 4 && enrollment && quote.data && (
            <StepShell title="Pay your first installment" subtitle={`Enrollment ${enrollment.number} is reserved. It becomes active once the first payment is confirmed.`}>
              <CheckoutPanel
                installmentId={enrollment.firstInstallmentId}
                amount={quote.data.installmentAmount}
                schemeName={scheme.name}
                sequence={1}
                count={scheme.installmentCount}
                dueDate={quote.data.startDate}
                welcome
              />
            </StepShell>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function Stepper({ step }: { step: number }) {
  return (
    <nav aria-label="Enrollment progress">
      <ol className="flex items-center">
        {STEPS.map((label, i) => (
          <li key={label} className={cn('flex items-center', i < STEPS.length - 1 && 'flex-1')} aria-current={i === step ? 'step' : undefined}>
            <div className="flex flex-col items-center gap-2">
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full border text-[12px] font-bold transition-all duration-500',
                  i < step ? 'border-brand bg-brand text-on-brand' : i === step ? 'border-night bg-night text-on-night ring-4 ring-brand/15 dark:border-brand dark:bg-brand dark:text-on-brand' : 'border-line-strong bg-surface text-muted',
                )}
              >
                {i < step ? <Check className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn('hidden whitespace-nowrap text-[11.5px] font-semibold sm:block', i <= step ? 'text-ink' : 'text-muted')}>{label}</span>
            </div>
            {i < STEPS.length - 1 && (
              <span className="mx-2 mb-0 h-px flex-1 bg-line sm:mb-6" aria-hidden>
                <span className="block h-px bg-brand transition-all duration-700 ease-luxe" style={{ width: i < step ? '100%' : '0%' }} />
              </span>
            )}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-center text-sm font-semibold text-ink sm:hidden">{STEPS[step]}</p>
    </nav>
  );
}

function StepShell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section>
      <h1 className="font-display text-[32px] font-semibold leading-tight text-ink sm:text-[38px]">{title}</h1>
      {subtitle && <p className="mt-1.5 text-[15px] text-muted">{subtitle}</p>}
      <div className="mt-7">{children}</div>
    </section>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return <div className="mt-8 flex justify-end border-t border-line pt-6 [&>button]:w-full sm:[&>button]:w-auto">{children}</div>;
}

function AmountChooser({ scheme, amount, onChange, error }: { scheme: Scheme; amount: string; onChange: (v: string) => void; error?: string }) {
  // Suggested chips only; the API validates the chosen amount against the scheme rules.
  const presets = useMemo(() => {
    const min = Number(scheme.minInstallmentAmount);
    const def = Number(scheme.installmentAmount);
    const max = Number(scheme.maxInstallmentAmount);
    return [...new Set([min, def, def * 2, def * 4])].filter((v) => v >= min && v <= max).sort((a, b) => a - b).slice(0, 4);
  }, [scheme]);
  return (
    <div>
      <p className="text-sm font-semibold text-ink-2">Monthly installment</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label="Suggested amounts">
        {presets.map((p) => {
          const active = String(p) === amount;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(String(p))}
              className={cn('rounded-lg border px-4 py-4 text-left transition-all', active ? 'border-brand bg-brand-soft/50 ring-4 ring-brand/10' : 'border-line-strong bg-surface hover:border-brand/50')}
            >
              <span className="block font-display text-2xl font-semibold text-ink tabular">{formatMoney(p)}</span>
              <span className="text-xs text-muted">{p === Number(scheme.installmentAmount) ? 'Recommended' : 'per month'}</span>
            </button>
          );
        })}
      </div>
      <FormField label="Or enter an amount" className="mt-5 max-w-xs" error={error} hint={`${formatMoney(scheme.minInstallmentAmount)} – ${formatMoney(scheme.maxInstallmentAmount)}, in multiples of ${formatMoney(scheme.amountStep)}`}>
        <AffixInput prefix="₹" inputMode="numeric" value={amount} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, '').slice(0, 9))} />
      </FormField>
    </div>
  );
}

function QuoteSummary({ quote, loading, scheme }: { quote?: { totalContribution: string; projectedBenefit: string; projectedMaturityValue: string; maturityDate: string }; loading: boolean; scheme: Scheme }) {
  return (
    <div className={cn('mt-8 grid gap-px overflow-hidden rounded-xl border border-line bg-line transition-opacity sm:grid-cols-3', loading && 'opacity-60')} aria-live="polite">
      <Cell label="Total contribution" value={quote ? <Amount value={quote.totalContribution} /> : '—'} />
      <Cell label="Scheme benefit" value={quote ? (Number(quote.projectedBenefit) > 0 ? <Amount value={quote.projectedBenefit} /> : scheme.benefits[0]?.title ?? '—') : '—'} hint="If all installments are paid" />
      <Cell label="Maturity" value={quote ? formatDate(quote.maturityDate) : '—'} />
    </div>
  );
}

function Cell({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="bg-surface p-5">
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-display text-[26px] font-semibold leading-tight text-ink">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

function DetailsStep({ branchId, onBranch, onContinue }: { branchId?: string; onBranch: (id: string) => void; onContinue: () => void }) {
  const me = useMe();
  const update = useUpdateMe();
  const { branches } = useBranding();
  const [editing, setEditing] = useState(false);
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema) });

  useEffect(() => {
    if (me.data) form.reset({ fullName: me.data.fullName, email: me.data.email ?? '', pincode: me.data.pincode ?? '' });
  }, [me.data, form]);

  useEffect(() => {
    if (branchId || !branches.length) return;
    const preferred = me.data?.branch?.id ?? branches.find((b) => b.code === APP_CONFIG.BRANCH_ID)?.id ?? branches[0].id;
    onBranch(preferred);
  }, [branchId, branches, me.data, onBranch]);

  if (me.isPending) return <CardSkeleton />;
  if (me.isError) return <ErrorState error={me.error} onRetry={() => me.refetch()} />;

  const save = form.handleSubmit(async (v) => {
    try {
      await update.mutateAsync({ fullName: v.fullName, email: v.email || null, pincode: v.pincode || null });
      setEditing(false);
    } catch (e) {
      form.setError('root', { message: errorMessage(e) });
    }
  });

  return (
    <>
      <div className="rounded-xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-center justify-between">
          <p className="eyebrow">Customer details</p>
          {!editing && (
            <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
              <PencilLine /> Edit
            </Button>
          )}
        </div>
        {editing ? (
          <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
            <FormField label="Full name" required error={form.formState.errors.fullName?.message} className="sm:col-span-2">
              <Input {...form.register('fullName')} autoComplete="name" />
            </FormField>
            <FormField label="Email" optional error={form.formState.errors.email?.message}>
              <Input type="email" {...form.register('email')} autoComplete="email" />
            </FormField>
            <FormField label="PIN code" optional error={form.formState.errors.pincode?.message}>
              <Input inputMode="numeric" maxLength={6} {...form.register('pincode')} />
            </FormField>
            {form.formState.errors.root && <p className="text-sm text-danger sm:col-span-2">{form.formState.errors.root.message}</p>}
            <div className="flex gap-3 sm:col-span-2">
              <Button type="submit" loading={update.isPending}>
                Save details
              </Button>
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <dl className="mt-2 divide-y divide-line">
            <InfoRow label="Full name" value={me.data.fullName} strong />
            <InfoRow label="Mobile" value={<span className="inline-flex items-center gap-1.5">{maskMobile(me.data.mobile)} <BadgeCheck className="size-4 text-success" /></span>} />
            <InfoRow label="Email" value={me.data.email ?? <span className="text-muted">Not provided</span>} />
            <InfoRow label="PIN code" value={me.data.pincode ?? <span className="text-muted">Not provided</span>} />
            <InfoRow label="Customer ID" value={<span className="font-mono text-xs">{me.data.customerCode}</span>} />
          </dl>
        )}
      </div>

      {branches.length > 0 && (
        <FormField label="Your showroom" hint="Where you will visit to redeem your savings." className="mt-6 max-w-md">
          <Select value={branchId} onValueChange={onBranch}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a showroom" />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name} · {b.city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      )}

      <Footer>
        <Button size="lg" onClick={onContinue} disabled={editing}>
          Confirm details <ArrowRight />
        </Button>
      </Footer>
    </>
  );
}
