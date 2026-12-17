import { useState } from 'react';
import { Plus } from 'lucide-react';
import { DataTable, type Column } from '@/components/common/data-table';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { GENERIC_STATUS } from '@/constants/status';
import { Can, useCan } from '@/routes/guards';
import type { Offer } from '@/types/api';
import { formatDate } from '@/utils/format';
import { useAdminList, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { SingleImageField } from '../components/media';
import { useCategoryOptions } from './products-page';

export default function AdminOffersPage() {
  const q = useAdminList<Offer>('offers', '/offers', { limit: 50 });
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const can = useCan();
  const cols: Column<Offer>[] = [
    { key: 'i', header: '', className: 'w-16', cell: (o) => (o.imageUrl ? <img src={o.imageUrl} alt="" className="size-12 rounded-md object-cover" /> : <span className="block size-12 rounded-md bg-surface-2" />) },
    { key: 't', header: 'Offer', cell: (o) => <span><span className="block font-semibold text-ink">{o.title}</span><span className="text-xs text-muted">{o.subtitle}</span></span> },
    { key: 'd', header: 'Discount', cell: (o) => (o.discountType === 'PERCENT' ? `${Number(o.discountValue)}% off` : o.discountType === 'FLAT' ? `₹${Number(o.discountValue)} off` : '—') },
    { key: 'v', header: 'Valid', cell: (o) => `${formatDate(o.validFrom)} – ${o.validTo ? formatDate(o.validTo) : 'open'}` },
    { key: 's', header: 'Status', cell: (o) => <StatusBadge status={o.status} map={GENERIC_STATUS} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="Ecommerce" title="Offers" description="Promotions and member events. Offers with a discount are applied automatically to matching products in the shop." actions={<Can perm="offers.manage"><Button onClick={() => setEditing('new')}><Plus /> New offer</Button></Can>} />
      <DataTable columns={cols} rows={q.data?.items} loading={q.isPending} error={q.error} onRowClick={can('offers.manage') ? setEditing : undefined} empty="No offers yet" caption="Offers" />
      {editing && <OfferDialog offer={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function OfferDialog({ offer, onClose }: { offer?: Offer; onClose: () => void }) {
  const cats = useCategoryOptions();
  const banners = useAdminList<{ id: string; name: string }>('banners', '/admin/banners', { limit: 100 });
  const can = useCan();
  const [v, setV] = useState({
    title: offer?.title ?? '', subtitle: offer?.subtitle ?? '', description: offer?.description ?? '', imageUrl: offer?.imageUrl ?? '', ctaLabel: offer?.ctaLabel ?? '', ctaUrl: offer?.ctaUrl ?? '',
    validFrom: (offer?.validFrom ?? new Date().toISOString()).slice(0, 10), validTo: offer?.validTo?.slice(0, 10) ?? '', status: offer?.status ?? 'ACTIVE',
    offerType: offer?.offerType ?? 'GENERAL', discountType: offer?.discountType ?? 'NONE', discountValue: offer?.discountValue ? String(Number(offer.discountValue)) : '',
    categoryIds: offer?.applicableCategoryIds ?? [], terms: offer?.terms ?? '', bannerId: offer?.bannerId ?? '',
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((s) => ({ ...s, [k]: e.target.value }));
  const { categoryIds, ...rest } = v;
  const data = {
    ...rest,
    subtitle: v.subtitle || undefined, imageUrl: v.imageUrl || undefined, ctaLabel: v.ctaLabel || undefined, ctaUrl: v.ctaUrl || undefined, validTo: v.validTo || undefined,
    offerType: v.offerType.trim().toUpperCase().replace(/[^A-Z0-9_]+/g, '_') || 'GENERAL', discountValue: v.discountType === 'NONE' ? '0' : v.discountValue || '0',
    applicableCategoryIds: categoryIds, terms: v.terms || undefined, bannerId: v.bannerId || (offer ? null : undefined),
  };
  const save = useAdminMutation<void>(() => (offer ? { method: 'PATCH', url: `/offers/${offer.id}`, data } : { method: 'POST', url: '/offers', data }), { invalidate: ['offers'], success: 'Offer saved' });
  const archive = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/offers/${offer?.id}` }), { invalidate: ['offers'], success: 'Offer archived' });
  const discount = Number(v.discountValue);
  const discountOk = v.discountType === 'NONE' || (discount > 0 && (v.discountType !== 'PERCENT' || discount <= 100));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="xl">
        <DialogHeader><DialogTitle>{offer ? 'Edit offer' : 'New offer'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <FormField label="Offer name" required className="sm:col-span-2"><Input value={v.title} onChange={set('title')} /></FormField>
          <FormField label="Offer type" hint="Your own label, e.g. FESTIVE"><Input value={v.offerType} onChange={(e) => setV((x) => ({ ...x, offerType: e.target.value.toUpperCase() }))} list="offer-types" /></FormField>
          <datalist id="offer-types">{['GENERAL', 'FESTIVE', 'MAKING_CHARGE', 'MEMBER_EVENT', 'BRIDAL', 'CLEARANCE'].map((t) => <option key={t} value={t} />)}</datalist>
          <FormField label="Subtitle" optional><Input value={v.subtitle} onChange={set('subtitle')} /></FormField>
          <FormField label="Image" optional className="lg:col-span-2"><SingleImageField value={v.imageUrl} onChange={(url) => setV((x) => ({ ...x, imageUrl: url }))} folder="banners" /></FormField>
          <FormField label="Description" required className="sm:col-span-2 lg:col-span-3"><Textarea value={v.description} onChange={set('description')} rows={3} /></FormField>
          <FormField label="Discount">
            <SimpleSelect label="Discount type" value={v.discountType} onChange={(d) => setV((x) => ({ ...x, discountType: d as 'NONE' }))} options={[['NONE', 'No discount (information only)'], ['PERCENT', 'Percentage off'], ['FLAT', 'Flat amount off per item']]} className="w-full" />
          </FormField>
          {v.discountType !== 'NONE' && (
            <FormField label={v.discountType === 'PERCENT' ? 'Percent off' : 'Amount off (₹)'} error={discountOk ? undefined : v.discountType === 'PERCENT' ? 'Between 0 and 100' : 'Enter an amount'}>
              <Input inputMode="decimal" value={v.discountValue} onChange={set('discountValue')} />
            </FormField>
          )}
          <FormField label="Linked banner" optional>
            <SimpleSelect label="Banner" value={v.bannerId || 'NONE'} onChange={(b) => setV((x) => ({ ...x, bannerId: b === 'NONE' ? '' : b }))} options={[['NONE', 'None'], ...(banners.data?.items ?? []).map((b) => [b.id, b.name] as [string, string])]} className="w-full" />
          </FormField>
          {v.discountType !== 'NONE' && (
            <fieldset className="sm:col-span-2 lg:col-span-3">
              <legend className="mb-2 text-[13px] font-semibold text-ink-2">Applies to categories <span className="font-normal text-muted">(the discount is applied automatically in the shop and at checkout)</span></legend>
              <div className="flex flex-wrap gap-2">
                {cats.all.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-[13px]">
                    <Checkbox checked={categoryIds.includes(c.id)} onCheckedChange={(on) => setV((x) => ({ ...x, categoryIds: on ? [...x.categoryIds, c.id] : x.categoryIds.filter((i) => i !== c.id) }))} />
                    {c.parentId ? `— ${c.name}` : c.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <FormField label="Button label" optional><Input value={v.ctaLabel} onChange={set('ctaLabel')} /></FormField>
          <FormField label="Button link" optional><Input value={v.ctaUrl} onChange={set('ctaUrl')} placeholder="/shop" /></FormField>
          <FormField label="Status"><SimpleSelect label="Status" value={v.status} onChange={(s) => setV((x) => ({ ...x, status: s as Offer['status'] }))} options={[['DRAFT', 'Draft'], ['ACTIVE', 'Active'], ['EXPIRED', 'Expired']]} className="w-full" /></FormField>
          <FormField label="Valid from" required><Input type="date" value={v.validFrom} onChange={set('validFrom')} /></FormField>
          <FormField label="Valid to" optional><Input type="date" value={v.validTo} onChange={set('validTo')} /></FormField>
          <div />
          <FormField label="Terms & conditions" optional className="sm:col-span-2 lg:col-span-3"><Textarea value={v.terms} onChange={set('terms')} rows={3} /></FormField>
        </div>
        <DialogFooter>
          {offer && can('offers.manage') && <Button variant="danger-outline" className="sm:mr-auto" loading={archive.isPending} onClick={async () => { await archive.mutateAsync(); onClose(); }}>Archive</Button>}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={v.title.trim().length < 3 || v.description.trim().length < 10 || !discountOk || (v.discountType !== 'NONE' && !categoryIds.length)} loading={save.isPending} onClick={async () => { await save.mutateAsync(); onClose(); }}>Save offer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
