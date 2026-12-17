import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { ApiError } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox, Switch } from '@/components/ui/controls';
import { AffixInput, Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BENEFIT_TYPE_LABEL, SCHEME_STATUS } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useCan } from '@/routes/guards';
import type { Scheme, SchemeStatus } from '@/types/api';
import { useAdminGet, useAdminMutation } from '../api';

const money = z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter a valid amount');
const schema = z
  .object({
    contributionModel:z.enum(['FIXED_INSTALLMENT','FLEXIBLE_CONTRIBUTION','ONE_TIME','RECURRING','FAMILY_SHARED']),
    code: z.string().regex(/^[A-Z0-9-]{2,32}$/, '2–32 uppercase letters, digits or -'),
    name: z.string().trim().min(3).max(160),
    tagline: z.string().max(200).optional(),
    description: z.string().trim().min(10, 'Describe the scheme (min 10 characters)'),
    imageUrl: z.string().max(500).optional(),
    frequency: z.enum(['MONTHLY', 'WEEKLY']),
    installmentCount: z.coerce.number().int().min(1).max(120),
    installmentAmount: money,
    minInstallmentAmount: money,
    maxInstallmentAmount: money,
    amountStep: money,
    gracePeriodDays: z.coerce.number().int().min(0).max(60),
    maturityExtraDays: z.coerce.number().int().min(0).max(365),
    redemptionWindowDays: z.coerce.number().int().min(1).max(3650),
    allowPrematureRedemption: z.boolean(),
    minInstallmentsForPremature: z.coerce.number().int().min(0).max(120),
    eligibility: z.string().max(3000).optional(),
    enrollmentStartDate: z.string().optional(),
    enrollmentEndDate: z.string().optional(),
    isFeatured: z.boolean(),
    visibleToCustomers: z.boolean(),
    accountingMode: z.enum(['MONEY_SAVINGS', 'GOLD_WEIGHT_ACCUMULATION']),
    goldPurity: z.string(),
    branchIds: z.array(z.string()),
    benefits: z.array(z.object({ type: z.enum(['BONUS_INSTALLMENT', 'PERCENT_OF_CONTRIBUTION', 'FIXED_AMOUNT', 'MAKING_CHARGE_DISCOUNT', 'INFORMATIONAL', 'GIFT']), title: z.string().trim().min(2), description: z.string().optional(), value: z.string().regex(/^\d{1,10}(\.\d{1,4})?$/, 'Number') })).min(1, 'Add at least one benefit'),
    terms: z.array(z.object({ content: z.string().trim().min(3), isImportant: z.boolean() })).min(1, 'Add at least one term'),
    faqs: z.array(z.object({ question: z.string().trim().min(3), answer: z.string().trim().min(3) })),
  })
  .refine((v) => Number(v.minInstallmentAmount) <= Number(v.maxInstallmentAmount), { path: ['maxInstallmentAmount'], message: 'Must be ≥ minimum' });
type Values = z.infer<typeof schema>;

const NEXT: Record<SchemeStatus, { to: SchemeStatus; label: string }[]> = {
  DRAFT: [{ to: 'ACTIVE', label: 'Activate' }, { to: 'ARCHIVED', label: 'Archive' }],
  ACTIVE: [{ to: 'PAUSED', label: 'Pause enrollments' }, { to: 'CLOSED', label: 'Close' }],
  PAUSED: [{ to: 'ACTIVE', label: 'Resume' }, { to: 'CLOSED', label: 'Close' }],
  CLOSED: [{ to: 'ARCHIVED', label: 'Archive' }],
  ARCHIVED: [],
};

function toValues(s?: Scheme): Values {
  return {
    contributionModel:s?.contributionModel??'FIXED_INSTALLMENT',
    code: s?.code ?? '', name: s?.name ?? '', tagline: s?.tagline ?? '', description: s?.description ?? '', imageUrl: s?.imageUrl ?? '',
    frequency: s?.frequency ?? 'MONTHLY', installmentCount: s?.installmentCount ?? 11,
    installmentAmount: s ? String(Number(s.installmentAmount)) : '5000', minInstallmentAmount: s ? String(Number(s.minInstallmentAmount)) : '1000',
    maxInstallmentAmount: s ? String(Number(s.maxInstallmentAmount)) : '100000', amountStep: s ? String(Number(s.amountStep)) : '500',
    gracePeriodDays: s?.gracePeriodDays ?? 7, maturityExtraDays: s?.maturityExtraDays ?? 0, redemptionWindowDays: s?.redemptionWindowDays ?? 365,
    allowPrematureRedemption: s?.allowPrematureRedemption ?? false, minInstallmentsForPremature: s?.minInstallmentsForPremature ?? 0,
    eligibility: s?.eligibility ?? '', enrollmentStartDate: s?.enrollmentStartDate?.slice(0, 10) ?? '', enrollmentEndDate: s?.enrollmentEndDate?.slice(0, 10) ?? '',
    isFeatured: s?.isFeatured ?? false,
    visibleToCustomers: s?.visibleToCustomers ?? true,
    accountingMode: s?.accountingMode ?? 'MONEY_SAVINGS',
    goldPurity: s?.goldPurity ?? '',
    branchIds: s?.branchIds ?? [],
    benefits: s?.benefits.map((b) => ({ type: b.type, title: b.title, description: b.description ?? '', value: String(Number(b.value)) })) ?? [{ type: 'BONUS_INSTALLMENT', title: 'One installment added by us', description: '', value: '1' }],
    terms: s?.terms?.map((t) => ({ content: t.content, isImportant: t.isImportant })) ?? [{ content: '', isImportant: true }],
    faqs: s?.faqs?.map((f) => ({ question: f.question, answer: f.answer })) ?? [],
  };
}

export default function SchemeFormPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const q = useAdminGet<Scheme>('scheme', isNew ? null : `/schemes/${id}`);
  if (!isNew && q.isPending) return <CardSkeleton />;
  if (!isNew && q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <SchemeForm scheme={isNew ? undefined : q.data} />;
}

function SchemeForm({ scheme }: { scheme?: Scheme }) {
  const navigate = useNavigate();
  const can = useCan();
  const form = useForm<Values>({ resolver: zodResolver(schema) as never, defaultValues: toValues(scheme) });
  const { branches } = useBranding();
  useEffect(() => form.reset(toValues(scheme)), [scheme, form]);
  const benefits = useFieldArray({ control: form.control, name: 'benefits' });
  const terms = useFieldArray({ control: form.control, name: 'terms' });
  const faqs = useFieldArray({ control: form.control, name: 'faqs' });
  const readOnly = !can(scheme ? 'schemes.update' : 'schemes.create') || scheme?.status === 'ARCHIVED';

  const save = useAdminMutation<Values, Scheme>(
    (v) => {
      const body = { ...v, enrollmentStartDate: v.enrollmentStartDate || undefined, enrollmentEndDate: v.enrollmentEndDate || undefined, imageUrl: v.imageUrl || undefined, tagline: v.tagline || undefined, eligibility: v.eligibility || undefined, goldPurity: v.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' ? v.goldPurity || undefined : null };
      if (!scheme) return { method: 'POST', url: '/schemes', data: body };
      const { code: _c, ...rest } = body;
      return { method: 'PATCH', url: `/schemes/${scheme.id}`, data: rest };
    },
    { invalidate: ['schemes', 'scheme'], success: scheme ? 'Scheme saved' : 'Scheme created as draft', silent: true },
  );
  const status = useAdminMutation<SchemeStatus>((s) => ({ method: 'PATCH', url: `/schemes/${scheme?.id}/status`, data: { status: s } }), { invalidate: ['schemes', 'scheme'], success: 'Status updated' });

  const submit = form.handleSubmit(async (v) => {
    try {
      const s = await save.mutateAsync(v);
      if (!scheme) navigate(`/admin/schemes/${s.id}`, { replace: true });
    } catch (e) {
      form.setError('root', { message: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
    }
  });
  const err = form.formState.errors;
  const reg = form.register;

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader
        back="/admin/schemes"
        eyebrow={scheme ? scheme.code : 'New scheme'}
        title={scheme ? scheme.name : 'Create scheme'}
        actions={
          <>
            {scheme && <StatusBadge status={scheme.status} map={SCHEME_STATUS} className="h-7 px-3" />}
            {scheme && can('schemes.publish') && NEXT[scheme.status].map((n) => (
              <Button key={n.to} type="button" variant="outline" loading={status.isPending} onClick={() => status.mutate(n.to)}>{n.label}</Button>
            ))}
            {!readOnly && <Button type="submit" loading={save.isPending}>{scheme ? 'Save changes' : 'Create draft'}</Button>}
          </>
        }
      />
      {err.root && <p role="alert" className="mb-5 rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">{err.root.message}</p>}
      {scheme && scheme.status !== 'DRAFT' && <p className="mb-5 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">Changing benefits or terms creates terms version {scheme.termsVersion + 1}. Existing enrollments keep the version their customers accepted.</p>}
      <Card className="mb-6 p-6">
        <h2 className="mb-4 font-display text-xl font-semibold text-ink">Contribution & accounting</h2>
      <label className="mb-4 block text-sm">Contribution model
        <select {...reg('contributionModel')} disabled={readOnly} className="mt-2 block w-full rounded-md border border-line bg-surface p-3">
          <option value="FIXED_INSTALLMENT">Fixed installments</option><option value="FLEXIBLE_CONTRIBUTION">Flexible contributions</option><option value="ONE_TIME">One-time contribution</option><option value="RECURRING">Recurring scheduled contributions</option><option value="FAMILY_SHARED">Family shared (configure a Family plan)</option>
        </select>
        <p className="mt-2 text-muted">Duration is the configured number of periods. Flexible plans allow repeated contributions; use percentage, fixed or non-monetary benefits. Recurring plans use manual scheduled payments.</p>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">Accounting
          <select {...reg('accountingMode')} disabled={readOnly} className="mt-2 block w-full rounded-md border border-line bg-surface p-3">
            <option value="MONEY_SAVINGS">Money savings (rupees)</option><option value="GOLD_WEIGHT_ACCUMULATION">Gold accumulation (grams)</option>
          </select>
          <p className="mt-2 text-muted">Gold accumulation credits grams at the rate published when each payment is made. Existing enrollments keep the accounting they joined with.</p>
        </label>
        {form.watch('accountingMode') === 'GOLD_WEIGHT_ACCUMULATION' && (
          <label className="block text-sm">Gold purity
            <select {...reg('goldPurity')} disabled={readOnly} className="mt-2 block w-full rounded-md border border-line bg-surface p-3">
              <option value="">Choose purity</option><option value="K24">24K</option><option value="K22">22K</option><option value="K18">18K</option>
            </select>
            {err.goldPurity && <p className="mt-1 text-danger">{err.goldPurity.message}</p>}
          </label>
        )}
      </div>
      </Card>

      <fieldset disabled={readOnly} className="grid gap-6 xl:grid-cols-2">
        <Card className="space-y-4 p-6">
          <h2 className="font-display text-xl font-semibold text-ink">Overview</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Code" required error={err.code?.message}><Input {...reg('code')} disabled={!!scheme} className="font-mono uppercase" /></FormField>
            <FormField label="Name" required error={err.name?.message} className="sm:col-span-2"><Input {...reg('name')} /></FormField>
          </div>
          <FormField label="Tagline" optional><Input {...reg('tagline')} /></FormField>
          <FormField label="Description" required error={err.description?.message}><Textarea rows={4} {...reg('description')} /></FormField>
          <FormField label="Image URL" optional hint="e.g. /images/bangles-stack.webp"><Input {...reg('imageUrl')} /></FormField>
          <FormField label="Eligibility" optional><Textarea rows={2} {...reg('eligibility')} /></FormField>
          <label className="flex items-center gap-3 text-sm font-medium text-ink"><Switch checked={form.watch('isFeatured')} onCheckedChange={(v) => form.setValue('isFeatured', v, { shouldDirty: true })} /> Featured on the scheme list</label>
          <label className="flex items-center gap-3 text-sm font-medium text-ink"><Switch checked={form.watch('visibleToCustomers')} onCheckedChange={(v) => form.setValue('visibleToCustomers', v, { shouldDirty: true })} /> Visible in the customer app <span className="font-normal text-muted">(off = counter enrollment only)</span></label>
          <fieldset>
            <legend className="text-sm font-medium text-ink">Branch availability</legend>
            <p className="mb-2 text-xs text-muted">Leave all unchecked to offer the scheme at every branch.</p>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {branches.map((b) => {
                const ids = form.watch('branchIds');
                return (
                  <label key={b.id} className="flex items-center gap-2 text-sm text-ink-2">
                    <Checkbox checked={ids.includes(b.id)} onCheckedChange={(on) => form.setValue('branchIds', on ? [...ids, b.id] : ids.filter((x) => x !== b.id), { shouldDirty: true })} /> {b.name}
                  </label>
                );
              })}
            </div>
          </fieldset>
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="font-display text-xl font-semibold text-ink">Installments & maturity</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Frequency">
              <Select value={form.watch('frequency')} onValueChange={(v) => form.setValue('frequency', v as 'MONTHLY', { shouldDirty: true })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="MONTHLY">Monthly</SelectItem><SelectItem value="WEEKLY">Weekly</SelectItem></SelectContent>
              </Select>
            </FormField>
            <FormField label="Number of installments" required error={err.installmentCount?.message}><Input type="number" min={1} max={120} {...reg('installmentCount')} /></FormField>
            <FormField label="Default installment" required error={err.installmentAmount?.message}><AffixInput prefix="₹" {...reg('installmentAmount')} /></FormField>
            <FormField label="Amount step" required error={err.amountStep?.message}><AffixInput prefix="₹" {...reg('amountStep')} /></FormField>
            <FormField label="Minimum installment" required error={err.minInstallmentAmount?.message}><AffixInput prefix="₹" {...reg('minInstallmentAmount')} /></FormField>
            <FormField label="Maximum installment" required error={err.maxInstallmentAmount?.message}><AffixInput prefix="₹" {...reg('maxInstallmentAmount')} /></FormField>
            <FormField label="Grace period (days)"><Input type="number" {...reg('gracePeriodDays')} /></FormField>
            <FormField label="Extra days to maturity"><Input type="number" {...reg('maturityExtraDays')} /></FormField>
            <FormField label="Redemption window (days)"><Input type="number" {...reg('redemptionWindowDays')} /></FormField>
            <FormField label="Early redemption after N paid"><Input type="number" {...reg('minInstallmentsForPremature')} disabled={!form.watch('allowPrematureRedemption')} /></FormField>
            <FormField label="Enrollment opens" optional><Input type="date" {...reg('enrollmentStartDate')} /></FormField>
            <FormField label="Enrollment closes" optional><Input type="date" {...reg('enrollmentEndDate')} /></FormField>
          </div>
          <label className="flex items-center gap-3 text-sm font-medium text-ink"><Switch checked={form.watch('allowPrematureRedemption')} onCheckedChange={(v) => form.setValue('allowPrematureRedemption', v, { shouldDirty: true })} /> Allow early redemption (without benefit)</label>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold text-ink">Benefits</h2><Button type="button" size="sm" variant="ghost" onClick={() => benefits.append({ type: 'INFORMATIONAL', title: '', description: '', value: '0' })}><Plus /> Add</Button></div>
          {err.benefits?.root?.message && <p className="mt-2 text-sm text-danger">{err.benefits.root.message}</p>}
          <div className="mt-4 space-y-4">
            {benefits.fields.map((f, i) => (
              <div key={f.id} className="grid gap-3 rounded-lg border border-line p-4 sm:grid-cols-[1fr_120px_auto]">
                <Select value={form.watch(`benefits.${i}.type`)} onValueChange={(v) => form.setValue(`benefits.${i}.type`, v as never, { shouldDirty: true })}>
                  <SelectTrigger size="sm" aria-label="Benefit type"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(BENEFIT_TYPE_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
                </Select>
                <Input className="h-9 text-sm" aria-label="Value" placeholder="Value" {...reg(`benefits.${i}.value`)} />
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => benefits.remove(i)} aria-label="Remove benefit"><Trash2 /></Button>
                <Input className="h-9 text-sm sm:col-span-3" placeholder="Title shown to customers" aria-label="Benefit title" {...reg(`benefits.${i}.title`)} />
                <Input className="h-9 text-sm sm:col-span-3" placeholder="Description (optional)" aria-label="Benefit description" {...reg(`benefits.${i}.description`)} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold text-ink">Terms & conditions</h2><Button type="button" size="sm" variant="ghost" onClick={() => terms.append({ content: '', isImportant: false })}><Plus /> Add</Button></div>
          {err.terms?.root?.message && <p className="mt-2 text-sm text-danger">{err.terms.root.message}</p>}
          <ol className="mt-4 space-y-3">
            {terms.fields.map((f, i) => (
              <li key={f.id} className="rounded-lg border border-line p-3">
                <Textarea rows={3} className="min-h-0 text-sm" aria-label={`Term ${i + 1}`} {...reg(`terms.${i}.content`)} />
                <div className="mt-2 flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-medium text-ink-2"><Checkbox checked={form.watch(`terms.${i}.isImportant`)} onCheckedChange={(v) => form.setValue(`terms.${i}.isImportant`, v === true, { shouldDirty: true })} /> Important (shown before joining)</label>
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => terms.remove(i)} aria-label="Remove term"><Trash2 /></Button>
                </div>
              </li>
            ))}
          </ol>
        </Card>

        <Card className="p-6 xl:col-span-2">
          <div className="flex items-center justify-between"><h2 className="font-display text-xl font-semibold text-ink">FAQ</h2><Button type="button" size="sm" variant="ghost" onClick={() => faqs.append({ question: '', answer: '' })}><Plus /> Add</Button></div>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {faqs.fields.map((f, i) => (
              <div key={f.id} className="space-y-2 rounded-lg border border-line p-3">
                <div className="flex gap-2"><Input className="h-9 text-sm" placeholder="Question" aria-label="Question" {...reg(`faqs.${i}.question`)} /><Button type="button" variant="ghost" size="icon-sm" onClick={() => faqs.remove(i)} aria-label="Remove FAQ"><Trash2 /></Button></div>
                <Textarea rows={2} className="min-h-0 text-sm" placeholder="Answer" aria-label="Answer" {...reg(`faqs.${i}.answer`)} />
              </div>
            ))}
            {!faqs.fields.length && <p className="text-sm text-muted">No FAQs yet.</p>}
          </div>
        </Card>
      </fieldset>
    </form>
  );
}
