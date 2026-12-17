import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Amount } from '@/components/common/amount';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { Badge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { useCan } from '@/routes/guards';
import { formatDate } from '@/utils/format';
import { useAdminGet, useAdminMutation } from '../api';

interface Coupon {
  id: string; code: string; description: string; discountType: 'PERCENT' | 'FLAT'; discountValue: string; maxDiscount: string | null; minOrderValue: string;
  usageLimit: number | null; perCustomerLimit: number; validFrom: string; validTo: string | null; active: boolean; used: number; discountGiven: string;
}
type Form = { code: string; description: string; discountType: 'PERCENT' | 'FLAT'; discountValue: string; maxDiscount: string; minOrderValue: string; usageLimit: string; perCustomerLimit: string; validFrom: string; validTo: string; active: boolean };
const today = () => new Date().toISOString().slice(0, 10);
const blank = (): Form => ({ code: '', description: '', discountType: 'PERCENT', discountValue: '', maxDiscount: '', minOrderValue: '0', usageLimit: '', perCustomerLimit: '1', validFrom: today(), validTo: '', active: true });
const toForm = (c: Coupon): Form => ({
  code: c.code, description: c.description, discountType: c.discountType, discountValue: String(Number(c.discountValue)), maxDiscount: c.maxDiscount ? String(Number(c.maxDiscount)) : '',
  minOrderValue: String(Number(c.minOrderValue)), usageLimit: c.usageLimit ? String(c.usageLimit) : '', perCustomerLimit: String(c.perCustomerLimit), validFrom: c.validFrom.slice(0, 10), validTo: c.validTo?.slice(0, 10) ?? '', active: c.active,
});

/** Checkout coupon codes. Usage counts orders that were not cancelled; checkout re-validates every code. */
export default function CouponsPage() {
  const q = useAdminGet<Coupon[]>('coupons', '/admin/coupons');
  const can = useCan();
  const [editing, setEditing] = useState<{ id?: string; form: Form } | null>(null);
  const save = useAdminMutation<{ id?: string; form: Form }>(({ id, form: f }) => ({
    method: id ? 'PATCH' : 'POST', url: id ? `/admin/coupons/${id}` : '/admin/coupons',
    data: {
      code: f.code.trim(), description: f.description.trim(), discountType: f.discountType, discountValue: f.discountValue, maxDiscount: f.maxDiscount || undefined, minOrderValue: f.minOrderValue || '0',
      usageLimit: f.usageLimit ? Number(f.usageLimit) : undefined, perCustomerLimit: Number(f.perCustomerLimit || 1),
      validFrom: new Date(`${f.validFrom}T00:00:00+05:30`).toISOString(), validTo: f.validTo ? new Date(`${f.validTo}T23:59:59+05:30`).toISOString() : undefined, active: f.active,
    },
  }), { invalidate: ['coupons'], success: 'Coupon saved' });

  const cols: Column<Coupon>[] = [
    { key: 'c', header: 'Code', cell: (c) => <span><span className="font-mono font-semibold text-ink">{c.code}</span><span className="block text-[11px] text-muted">{c.description}</span></span> },
    { key: 'd', header: 'Discount', cell: (c) => (c.discountType === 'PERCENT' ? `${Number(c.discountValue)}%${c.maxDiscount ? ` (max ₹${Number(c.maxDiscount)})` : ''}` : <Amount value={c.discountValue} />) },
    { key: 'm', header: 'Min. order', align: 'right', cell: (c) => <Amount value={c.minOrderValue} /> },
    { key: 'u', header: 'Used', align: 'right', cell: (c) => `${c.used}${c.usageLimit ? ` / ${c.usageLimit}` : ''}` },
    { key: 'g', header: 'Discount given', align: 'right', cell: (c) => <Amount value={c.discountGiven} /> },
    { key: 'v', header: 'Valid', cell: (c) => `${formatDate(c.validFrom)} – ${c.validTo ? formatDate(c.validTo) : 'no end'}` },
    { key: 's', header: '', cell: (c) => (c.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Off</Badge>) },
    { key: 'e', header: '', cell: (c) => can('offers.manage') && <Button size="sm" variant="outline" onClick={() => { save.reset(); setEditing({ id: c.id, form: toForm(c) }); }}>Edit</Button> },
  ];

  const f = editing?.form;
  const set = (patch: Partial<Form>) => editing && setEditing({ ...editing, form: { ...editing.form, ...patch } });
  return (
    <>
      <PageHeader eyebrow="Ecommerce" title="Coupons" description="Codes customers enter at checkout. Coupons apply after automatic offers, in whole rupees, and each order is checked against the usage limits." actions={can('offers.manage') && <Button onClick={() => { save.reset(); setEditing({ form: blank() }); }}><Plus /> New coupon</Button>} />
      {f && (
        <Card className="mb-6 space-y-4 p-6">
          <h2 className="font-display text-xl font-semibold text-ink">{editing.id ? `Edit ${f.code}` : 'New coupon'}</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField label="Code" required><Input value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className="font-mono uppercase" maxLength={40} /></FormField>
            <FormField label="Description" required className="sm:col-span-2"><Input value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} placeholder="Shown to the customer when applied" /></FormField>
            <FormField label="Discount type" required>
              <select className="h-11 w-full rounded-md border border-line bg-surface px-3 text-sm" value={f.discountType} onChange={(e) => set({ discountType: e.target.value as Form['discountType'] })}>
                <option value="PERCENT">Percentage</option><option value="FLAT">Flat amount (₹)</option>
              </select>
            </FormField>
            <FormField label={f.discountType === 'PERCENT' ? 'Percentage' : 'Amount (₹)'} required><Input inputMode="decimal" value={f.discountValue} onChange={(e) => set({ discountValue: e.target.value })} /></FormField>
            {f.discountType === 'PERCENT' && <FormField label="Maximum discount (₹)" optional><Input inputMode="decimal" value={f.maxDiscount} onChange={(e) => set({ maxDiscount: e.target.value })} /></FormField>}
            <FormField label="Minimum order (₹)"><Input inputMode="decimal" value={f.minOrderValue} onChange={(e) => set({ minOrderValue: e.target.value })} /></FormField>
            <FormField label="Total uses" optional hint="Blank = unlimited"><Input inputMode="numeric" value={f.usageLimit} onChange={(e) => set({ usageLimit: e.target.value })} /></FormField>
            <FormField label="Uses per customer"><Input inputMode="numeric" value={f.perCustomerLimit} onChange={(e) => set({ perCustomerLimit: e.target.value })} /></FormField>
            <FormField label="Valid from" required><Input type="date" value={f.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></FormField>
            <FormField label="Valid until" optional><Input type="date" value={f.validTo} onChange={(e) => set({ validTo: e.target.value })} /></FormField>
          </div>
          <label className="flex items-center gap-3 text-sm font-medium text-ink"><Switch checked={f.active} onCheckedChange={(v) => set({ active: v })} /> Active</label>
          <div className="flex gap-3">
            <Button loading={save.isPending} disabled={f.code.trim().length < 3 || f.description.trim().length < 3 || !f.discountValue} onClick={() => save.mutate(editing, { onSuccess: () => setEditing(null) })}>Save coupon</Button>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
          </div>
        </Card>
      )}
      <DataTable columns={cols} rows={q.data ?? []} loading={q.isPending} error={q.error} onRetry={() => q.refetch()} empty="No coupons yet" emptyDescription="Create a code for a festival or a private customer event." />
    </>
  );
}
