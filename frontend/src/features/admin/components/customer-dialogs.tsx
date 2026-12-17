import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiError } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { FormField } from '@/components/common/form-field';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AffixInput, Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBranding } from '@/hooks/use-branding';
import { useDebounce } from '@/hooks/use-utils';
import { useSession } from '@/store/session.store';
import type { AdminCustomer, Scheme, SchemeQuote } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useAdminGet, useAdminList, useAdminMutation } from '../api';

const customerSchema = z.object({
  fullName: z.string().trim().min(2, 'Enter the full name').max(160),
  mobile: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
  email: z.union([z.literal(''), z.string().email('Enter a valid email')]),
  pincode: z.union([z.literal(''), z.string().regex(/^[1-9]\d{5}$/, 'Enter a valid PIN code')]),
  branchId: z.string().optional(),
});
type CustomerValues = z.infer<typeof customerSchema>;

function applyServerErrors<T extends Record<string, unknown>>(e: unknown, setError: (f: keyof T | 'root', v: { message: string }) => void) {
  if (e instanceof ApiError && e.errors.length) e.errors.forEach((fe) => setError(fe.field as keyof T, { message: fe.messages[0] }));
  else setError('root', { message: e instanceof ApiError ? e.message : 'Something went wrong. Please try again.' });
}

export function CustomerFormDialog({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer?: AdminCustomer }) {
  const navigate = useNavigate();
  const { branches } = useBranding();
  const scoped = useSession((s) => s.staff.profile?.branchId);
  const form = useForm<CustomerValues>({ resolver: zodResolver(customerSchema) });
  useEffect(() => {
    if (open) form.reset({ fullName: customer?.fullName ?? '', mobile: customer?.mobile ?? '', email: customer?.email ?? '', pincode: customer?.pincode ?? '', branchId: customer?.branchId ?? scoped ?? branches[0]?.id });
  }, [open, customer, form, scoped, branches]);

  const save = useAdminMutation<CustomerValues, AdminCustomer>(
    (v) =>
      customer
        ? { method: 'PATCH', url: `/customers/${customer.id}`, data: { fullName: v.fullName, email: v.email || undefined, pincode: v.pincode || undefined, branchId: v.branchId } }
        : { method: 'POST', url: '/customers', data: { ...v, email: v.email || undefined, pincode: v.pincode || undefined } },
    { invalidate: ['customers', 'customer'], success: customer ? 'Customer updated' : 'Customer created', silent: true },
  );

  const submit = form.handleSubmit(async (v) => {
    try {
      const c = await save.mutateAsync(v);
      onOpenChange(false);
      if (!customer) navigate(`/admin/customers/${c.id}`);
    } catch (e) {
      applyServerErrors<CustomerValues>(e, form.setError);
    }
  });
  const { errors } = form.formState;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{customer ? 'Edit customer' : 'New customer'}</DialogTitle>
          <DialogDescription>Only the name and mobile number are required.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
          <FormField label="Full name" required error={errors.fullName?.message} className="sm:col-span-2">
            <Input {...form.register('fullName')} />
          </FormField>
          <FormField label="Mobile" required error={errors.mobile?.message} hint={customer ? 'Mobile is the login and cannot be changed' : undefined}>
            <AffixInput prefix="+91" inputMode="numeric" maxLength={10} disabled={!!customer} {...form.register('mobile')} />
          </FormField>
          <FormField label="PIN code" optional error={errors.pincode?.message}>
            <Input inputMode="numeric" maxLength={6} {...form.register('pincode')} />
          </FormField>
          <FormField label="Email" optional error={errors.email?.message} className="sm:col-span-2">
            <Input type="email" {...form.register('email')} />
          </FormField>
          {!scoped && (
            <FormField label="Home branch" className="sm:col-span-2">
              <Select value={form.watch('branchId')} onValueChange={(v) => form.setValue('branchId', v, { shouldDirty: true })}>
                <SelectTrigger>
                  <SelectValue placeholder="Select branch" />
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
          )}
          {errors.root && <p className="text-sm text-danger sm:col-span-2">{errors.root.message}</p>}
          <DialogFooter className="sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {customer ? 'Save changes' : 'Create customer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CustomerStatusDialog({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer: AdminCustomer }) {
  const [status, setStatus] = useState(customer.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE');
  const [reason, setReason] = useState('');
  const mutate = useAdminMutation<void>(() => ({ method: 'PATCH', url: `/customers/${customer.id}/status`, data: { status, reason } }), { invalidate: ['customers', 'customer'], success: 'Status updated' });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Change status</DialogTitle>
          <DialogDescription>Blocking or deactivating signs the customer out of all devices. The change is audited.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <FormField label="New status">
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[['ACTIVE', 'Active'], ['INACTIVE', 'Inactive'], ['BLOCKED', 'Blocked'], ['DELETED', 'Delete (anonymise)']].map(([v, l]) => (
                  <SelectItem key={v} value={v} disabled={v === customer.status}>
                    {l}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Reason" required>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />
          </FormField>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant={status === 'ACTIVE' ? 'primary' : 'danger'} disabled={reason.trim().length < 5} loading={mutate.isPending} onClick={async () => { await mutate.mutateAsync(); onOpenChange(false); }}>
            Update status
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Staff enroll a customer at the counter; the customer's consent is recorded explicitly. */
export function EnrollCustomerDialog({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer: AdminCustomer }) {
  const navigate = useNavigate();
  const schemes = useAdminList<Scheme>('schemes', '/schemes', { status: 'ACTIVE', limit: 50 }, open);
  const [schemeId, setSchemeId] = useState<string>();
  const [amount, setAmount] = useState('');
  const [consent, setConsent] = useState(false);
  const scheme = schemes.data?.items.find((s) => s.id === schemeId);
  const debounced = useDebounce(amount, 400);
  const quote = useAdminGet<SchemeQuote>('scheme-quote', schemeId && debounced ? `/schemes/${schemeId}/quote` : null, { amount: debounced });

  useEffect(() => {
    if (scheme) setAmount(String(Number(scheme.installmentAmount)));
  }, [scheme]);

  const enroll = useAdminMutation<void, { enrollment: { id: string } }>(
    () => ({ method: 'POST', url: '/enrollments', data: { schemeId, installmentAmount: amount, acceptTerms: true, termsVersion: scheme?.termsVersion, customerId: customer.id } }),
    { invalidate: ['enrollments', 'customer'], success: 'Enrollment created. Record the first payment to activate it.' },
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Enroll {customer.fullName}</DialogTitle>
          <DialogDescription>Walk the customer through the scheme terms before confirming.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Scheme" required>
            <Select value={schemeId} onValueChange={setSchemeId}>
              <SelectTrigger>
                <SelectValue placeholder="Select an active scheme" />
              </SelectTrigger>
              <SelectContent>
                {schemes.data?.items.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <FormField label="Monthly installment" required error={quote.error instanceof ApiError ? quote.error.message : undefined}>
            <AffixInput prefix="₹" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} disabled={!scheme} />
          </FormField>
        </div>
        {quote.data && !quote.isError && (
          <div className="mt-5 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line text-sm">
            {[
              ['Total contribution', <Amount key="t" value={quote.data.totalContribution} />],
              ['Benefit', <Amount key="b" value={quote.data.projectedBenefit} />],
              ['Maturity', formatDate(quote.data.maturityDate)],
            ].map(([l, v]) => (
              <div key={String(l)} className="bg-surface p-3">
                <p className="text-xs text-muted">{l}</p>
                <p className="mt-1 font-semibold text-ink">{v}</p>
              </div>
            ))}
          </div>
        )}
        {scheme && (
          <label className="mt-5 flex items-start gap-3 rounded-lg border border-line p-4">
            <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} className="mt-0.5" />
            <span className="text-sm text-ink-2">The customer has read and agreed to the {scheme.name} terms & conditions (version {scheme.termsVersion}).</span>
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={!scheme || !consent || !quote.data || quote.isError}
            loading={enroll.isPending}
            onClick={async () => {
              const r = await enroll.mutateAsync();
              onOpenChange(false);
              navigate(`/admin/enrollments/${r.enrollment.id}`);
            }}
          >
            Create enrollment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
