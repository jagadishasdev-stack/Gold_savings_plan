import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Archive, Plus, Save, Trash2, Video } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { request, staffApi } from '@/api/client';
import { ApiError, errorMessage } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { ConfirmationDialog } from '@/components/common/confirm-dialog';
import { FormField } from '@/components/common/form-field';
import { InfoRow, PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Switch } from '@/components/ui/controls';
import { AffixInput, Input, Textarea } from '@/components/ui/input';
import { PRODUCT_STATUS } from '@/constants/status';
import { useBranding } from '@/hooks/use-branding';
import { useCan } from '@/routes/guards';
import { useSession } from '@/store/session.store';
import type { ProductPrice, ProductStatus } from '@/types/api';
import { useAdminGet, useAdminMutation } from '../api';
import { SimpleSelect } from '../components/branch-select';
import { ImageManager, uploadMedia, type EditableImage } from '../components/media';
import { StockDialog } from './inventory-page';
import { useCategoryOptions } from './products-page';

interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  netWeight: string | null;
  priceAdjustment: string;
  status: 'ACTIVE' | 'INACTIVE';
}

interface AdminProduct {
  id: string;
  name: string;
  sku: string;
  categoryId: string | null;
  subcategoryId: string | null;
  collectionId: string | null;
  branchId: string | null;
  shortDescription: string | null;
  description: string | null;
  metal: string;
  purity: string | null;
  grossWeight: string | null;
  netWeight: string | null;
  stoneWeight: string | null;
  pricingMode: 'FIXED' | 'RATE_LINKED';
  wastagePercent: string;
  makingCharges: string;
  stoneCharges: string;
  otherCharges: string;
  taxPercent: string;
  mrp: string | null;
  offerPrice: string | null;
  finalPrice: string;
  goldRate: string | null;
  videoUrl: string | null;
  tags: string[];
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  visible: boolean;
  status: ProductStatus;
  images: { id: string; url: string; alt: string | null; isPrimary: boolean; sortOrder: number }[];
  variants: ProductVariant[];
  inventory: { id: string; variantId: string | null; quantity: number; lowStockThreshold: number }[];
  pricing: ProductPrice;
  stock: number;
  _count: { orderItems: number; wishlisted: number };
}

const blank = {
  name: '', sku: '', categoryId: '', subcategoryId: '', collectionId: '', branchId: '', shortDescription: '', description: '', metal: 'GOLD', purity: '22K',
  grossWeight: '', netWeight: '', stoneWeight: '', pricingMode: 'RATE_LINKED' as 'FIXED' | 'RATE_LINKED', wastagePercent: '0', makingCharges: '0', stoneCharges: '0', otherCharges: '0',
  taxPercent: '3', mrp: '', offerPrice: '', videoUrl: '', tags: '', isFeatured: false, isNewArrival: true, isBestSeller: false, visible: true, status: 'DRAFT' as ProductStatus,
  stockQuantity: '1', lowStockThreshold: '2',
};
type FormState = typeof blank;

const fromProduct = (p: AdminProduct): FormState => ({
  name: p.name, sku: p.sku, categoryId: p.categoryId ?? '', subcategoryId: p.subcategoryId ?? '', collectionId: p.collectionId ?? '', branchId: p.branchId ?? '',
  shortDescription: p.shortDescription ?? '', description: p.description ?? '', metal: p.metal, purity: p.purity ?? '', grossWeight: p.grossWeight ?? '', netWeight: p.netWeight ?? '',
  stoneWeight: p.stoneWeight ?? '', pricingMode: p.pricingMode, wastagePercent: String(Number(p.wastagePercent)), makingCharges: String(Number(p.makingCharges)),
  stoneCharges: String(Number(p.stoneCharges)), otherCharges: String(Number(p.otherCharges)), taxPercent: String(Number(p.taxPercent)), mrp: p.mrp ?? '', offerPrice: p.offerPrice ?? '',
  videoUrl: p.videoUrl ?? '', tags: p.tags.join(', '), isFeatured: p.isFeatured, isNewArrival: p.isNewArrival, isBestSeller: p.isBestSeller, visible: p.visible, status: p.status,
  stockQuantity: '0', lowStockThreshold: String(p.inventory.find((i) => !i.variantId)?.lowStockThreshold ?? 2),
});

export default function ProductFormPage() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const q = useAdminGet<AdminProduct>('product', isNew ? null : `/admin/products/${id}`);
  if (!isNew && q.isPending) return <CardSkeleton />;
  if (!isNew && q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <ProductForm key={q.data?.id ?? 'new'} product={isNew ? undefined : q.data} />;
}

function ProductForm({ product }: { product?: AdminProduct }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const can = useCan();
  const { branches } = useBranding();
  const scopedBranch = useSession((s) => s.staff.profile?.branchId);
  const cats = useCategoryOptions();
  const collections = useAdminGet<{ id: string; name: string }[]>('collections', '/admin/collections');
  const [v, setV] = useState<FormState>(product ? fromProduct(product) : blank);
  const [images, setImages] = useState<EditableImage[]>(product?.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt ?? undefined, isPrimary: i.isPrimary })) ?? []);
  const [variants, setVariants] = useState<(Partial<ProductVariant> & { key: string })[]>(product?.variants.filter((x) => x.status === 'ACTIVE').map((x) => ({ ...x, key: x.id })) ?? []);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [stockFor, setStockFor] = useState<{ variantId?: string; label: string; quantity: number } | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const editable = can(product ? 'products.update' : 'products.create');
  const archive = useAdminMutation<void>(() => ({ method: 'DELETE', url: `/admin/products/${product?.id}` }), { invalidate: ['products'], success: 'Product deleted' });

  useEffect(() => {
    if (!product && !v.branchId && scopedBranch) setV((s) => ({ ...s, branchId: scopedBranch }));
  }, [product, scopedBranch, v.branchId]);

  const set = <K extends keyof FormState>(k: K, value: FormState[K]) => {
    setV((s) => ({ ...s, [k]: value }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };
  const text = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.target.value as never);
  const subs = v.categoryId ? cats.childrenOf(v.categoryId) : [];
  const rateLinked = v.pricingMode === 'RATE_LINKED';

  const payload = () => {
    const n = (x: string) => (x.trim() === '' ? null : x.trim());
    return {
      name: v.name.trim(), sku: v.sku.trim(), categoryId: v.categoryId || null, subcategoryId: v.subcategoryId || null, collectionId: v.collectionId || null,
      ...(!scopedBranch && { branchId: v.branchId || null }), shortDescription: v.shortDescription.trim() || undefined, description: v.description.trim() || undefined,
      metal: v.metal, purity: n(v.purity), grossWeight: n(v.grossWeight), netWeight: n(v.netWeight), stoneWeight: n(v.stoneWeight), pricingMode: v.pricingMode,
      wastagePercent: v.wastagePercent || '0', makingCharges: v.makingCharges || '0', stoneCharges: v.stoneCharges || '0', otherCharges: v.otherCharges || '0', taxPercent: v.taxPercent || '0',
      mrp: n(v.mrp), offerPrice: n(v.offerPrice), videoUrl: n(v.videoUrl), tags: v.tags.split(',').map((t) => t.trim()).filter(Boolean),
      isFeatured: v.isFeatured, isNewArrival: v.isNewArrival, isBestSeller: v.isBestSeller, visible: v.visible, status: v.status,
      ...(!product && { stockQuantity: variants.length ? 0 : Number(v.stockQuantity || 0), lowStockThreshold: Number(v.lowStockThreshold || 2) }),
    };
  };

  const validate = () => {
    const e: Record<string, string> = {};
    if (v.name.trim().length < 2) e.name = 'Enter the product name';
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{1,59}$/.test(v.sku.trim())) e.sku = 'Letters, digits and . _ / - only';
    if (rateLinked) {
      if (v.metal !== 'GOLD') e.metal = 'Rate-linked pricing works for gold only';
      if (!(Number(v.netWeight) > 0)) e.netWeight = 'Net weight is needed to price from the gold rate';
      if (!['18K', '22K', '24K'].includes(v.purity.toUpperCase())) e.purity = 'Use 18K, 22K or 24K';
    } else if (!(Number(v.mrp) > 0) && !(Number(v.offerPrice) > 0)) e.mrp = 'Enter an MRP or offer price';
    if (v.mrp && v.offerPrice && Number(v.offerPrice) > Number(v.mrp)) e.offerPrice = 'Offer price cannot exceed the MRP';
    if (v.grossWeight && v.netWeight && Number(v.netWeight) > Number(v.grossWeight)) e.netWeight = 'Net weight cannot exceed gross weight';
    variants.forEach((x, i) => {
      if (!x.name?.trim()) e[`variant-${i}`] = 'Name each size';
      else if (!x.sku?.trim()) e[`variant-${i}`] = 'Give each size a SKU';
    });
    setErrors(e);
    if (Object.keys(e).length) toast.error('Please fix the highlighted fields');
    return !Object.keys(e).length;
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const saved = product
        ? await request<{ id: string }>(staffApi, { method: 'PATCH', url: `/admin/products/${product.id}`, data: payload() })
        : await request<{ id: string }>(staffApi, { method: 'POST', url: '/admin/products', data: payload() });
      await request(staffApi, { method: 'PUT', url: `/admin/products/${saved.id}/images`, data: { images: images.map((i) => ({ id: i.id, url: i.url, alt: i.alt, isPrimary: !!i.isPrimary })) } });
      if (variants.length || product?.variants.length) {
        await request(staffApi, {
          method: 'PUT',
          url: `/admin/products/${saved.id}/variants`,
          data: { variants: variants.map((x) => ({ id: x.id, sku: x.sku!.trim(), name: x.name!.trim(), netWeight: x.netWeight || null, priceAdjustment: x.priceAdjustment || '0' })) },
        });
      }
      await qc.invalidateQueries({ queryKey: ['admin', 'products'] });
      await qc.invalidateQueries({ queryKey: ['admin', 'product'] });
      toast.success(product ? 'Product saved' : 'Product created');
      if (!product) navigate(`/admin/products/${saved.id}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.errors.length) setErrors(Object.fromEntries(e.errors.map((x) => [x.field, x.messages[0]])));
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const baseStock = product?.inventory.find((i) => !i.variantId);

  return (
    <>
      <PageHeader
        back="/admin/products"
        eyebrow="Ecommerce"
        title={product ? product.name : 'Add product'}
        description={product ? <span className="font-mono text-xs">{product.sku} · {product._count.orderItems} orders · saved in {product._count.wishlisted} wishlists</span> : 'Customers see the product once its status is Active and it is visible.'}
        actions={
          <>
            {product && <StatusBadge status={product.status} map={PRODUCT_STATUS} />}
            {product && can('products.delete') && <Button variant="danger-outline" onClick={() => setConfirmArchive(true)}><Archive /> Delete</Button>}
            {editable && <Button onClick={() => void save()} loading={saving}><Save /> Save</Button>}
          </>
        }
      />
      <fieldset disabled={!editable} className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-6">
          <Section title="Details">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Product name" required error={errors.name} className="sm:col-span-2"><Input value={v.name} onChange={text('name')} /></FormField>
              <FormField label="Product code / SKU" required error={errors.sku}><Input value={v.sku} onChange={(e) => set('sku', e.target.value.toUpperCase())} className="font-mono" /></FormField>
              <FormField label="Tags" hint="Comma separated, used by search" optional><Input value={v.tags} onChange={text('tags')} placeholder="bridal, temple, antique" /></FormField>
              <FormField label="Category"><SimpleSelect label="Category" value={v.categoryId || 'NONE'} onChange={(x) => { set('categoryId', x === 'NONE' ? '' : x); set('subcategoryId', ''); }} options={[['NONE', 'No category'], ...cats.roots.map((c) => [c.id, c.name] as [string, string])]} className="w-full" /></FormField>
              <FormField label="Sub-category"><SimpleSelect label="Sub-category" value={v.subcategoryId || 'NONE'} onChange={(x) => set('subcategoryId', x === 'NONE' ? '' : x)} options={[['NONE', subs.length ? 'None' : 'No sub-categories'], ...subs.map((c) => [c.id, c.name] as [string, string])]} className="w-full" /></FormField>
              <FormField label="Collection"><SimpleSelect label="Collection" value={v.collectionId || 'NONE'} onChange={(x) => set('collectionId', x === 'NONE' ? '' : x)} options={[['NONE', 'No collection'], ...(collections.data ?? []).map((c) => [c.id, c.name] as [string, string])]} className="w-full" /></FormField>
              <FormField label="Branch" hint="Showroom holding the piece">
                <SimpleSelect label="Branch" value={v.branchId || 'ALL'} onChange={(x) => set('branchId', x === 'ALL' ? '' : x)} options={[...(scopedBranch ? [] : [['ALL', 'All branches'] as [string, string]]), ...branches.filter((b) => !scopedBranch || b.id === scopedBranch).map((b) => [b.id, b.name] as [string, string])]} className="w-full" />
              </FormField>
              <FormField label="Short description" optional className="sm:col-span-2"><Input value={v.shortDescription} onChange={text('shortDescription')} maxLength={300} /></FormField>
              <FormField label="Description" optional className="sm:col-span-2"><Textarea value={v.description} onChange={text('description')} rows={5} /></FormField>
            </div>
          </Section>

          <Section title="Images & video" description="The main image appears in listings; the rest form the gallery on the product page.">
            <ImageManager images={images} onChange={setImages} />
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {v.videoUrl ? (
                <>
                  <video src={v.videoUrl} className="h-24 rounded-md border border-line" muted controls />
                  <Button type="button" variant="ghost" size="sm" onClick={() => set('videoUrl', '')}><Trash2 /> Remove video</Button>
                </>
              ) : (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-line-strong px-3.5 py-2 text-[13px] font-semibold text-ink hover:border-brand">
                  <Video className="size-4" /> {uploadingVideo ? 'Uploading…' : 'Add product video'}
                  <input
                    type="file"
                    accept="video/mp4,video/webm"
                    hidden
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      setUploadingVideo(true);
                      try {
                        set('videoUrl', await uploadMedia(f, 'video'));
                      } catch (err) {
                        toast.error(errorMessage(err));
                      } finally {
                        setUploadingVideo(false);
                      }
                    }}
                  />
                </label>
              )}
              <span className="text-xs text-muted">MP4 or WebM, up to 40 MB.</span>
            </div>
          </Section>

          <Section title="Metal & weight">
            <div className="grid gap-4 sm:grid-cols-3">
              <FormField label="Metal" error={errors.metal}><SimpleSelect label="Metal" value={v.metal} onChange={(x) => set('metal', x)} options={[['GOLD', 'Gold'], ['DIAMOND', 'Diamond'], ['SILVER', 'Silver'], ['PLATINUM', 'Platinum'], ['OTHER', 'Other']]} className="w-full" /></FormField>
              <FormField label="Gold purity" error={errors.purity} hint="18K, 22K, 24K, 925…"><Input value={v.purity} onChange={(e) => set('purity', e.target.value.toUpperCase())} /></FormField>
              <div />
              <FormField label="Gross weight" optional><AffixInput prefix="g" inputMode="decimal" value={v.grossWeight} onChange={text('grossWeight')} /></FormField>
              <FormField label="Net weight" error={errors.netWeight} required={rateLinked}><AffixInput prefix="g" inputMode="decimal" value={v.netWeight} onChange={text('netWeight')} /></FormField>
              <FormField label="Stone weight" optional><AffixInput prefix="g" inputMode="decimal" value={v.stoneWeight} onChange={text('stoneWeight')} /></FormField>
            </div>
          </Section>

          <Section title="Pricing" description="Prices are always computed on the server. Rate-linked products follow the latest published gold rate.">
            <div className="mb-4 grid gap-2 sm:grid-cols-2">
              {[
                { k: 'RATE_LINKED' as const, t: 'Follow gold rate', d: 'Net weight × today’s rate + wastage + making + stones + other, plus GST' },
                { k: 'FIXED' as const, t: 'Fixed price', d: 'Use the MRP / offer price you enter (silver, diamonds, coins…)' },
              ].map((o) => (
                <button key={o.k} type="button" onClick={() => set('pricingMode', o.k)} aria-pressed={v.pricingMode === o.k} className={`rounded-lg border p-3 text-left ${v.pricingMode === o.k ? 'border-brand bg-brand-soft/40' : 'border-line'}`}>
                  <span className="block text-sm font-semibold text-ink">{o.t}</span>
                  <span className="block text-xs text-muted">{o.d}</span>
                </button>
              ))}
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              {rateLinked && <FormField label="Wastage (VA)"><AffixInput prefix="%" inputMode="decimal" value={v.wastagePercent} onChange={text('wastagePercent')} /></FormField>}
              <FormField label="Making charges"><AffixInput prefix="₹" inputMode="decimal" value={v.makingCharges} onChange={text('makingCharges')} /></FormField>
              <FormField label="Stone charges"><AffixInput prefix="₹" inputMode="decimal" value={v.stoneCharges} onChange={text('stoneCharges')} /></FormField>
              <FormField label="Other charges"><AffixInput prefix="₹" inputMode="decimal" value={v.otherCharges} onChange={text('otherCharges')} /></FormField>
              <FormField label="GST"><AffixInput prefix="%" inputMode="decimal" value={v.taxPercent} onChange={text('taxPercent')} /></FormField>
              <FormField label="MRP" error={errors.mrp} optional={rateLinked}><AffixInput prefix="₹" inputMode="decimal" value={v.mrp} onChange={text('mrp')} /></FormField>
              <FormField label="Offer price" error={errors.offerPrice} optional><AffixInput prefix="₹" inputMode="decimal" value={v.offerPrice} onChange={text('offerPrice')} /></FormField>
            </div>
            {rateLinked && <p className="mt-3 text-xs text-muted">MRP and offer price are ignored for rate-linked products; use Offers for promotions.</p>}
          </Section>

          <Section title="Sizes / variants" description="Optional. Each size has its own SKU, stock and price adjustment.">
            {variants.length === 0 && <p className="text-sm text-muted">No sizes — the product is sold as one item.</p>}
            <ul className="space-y-2">
              {variants.map((x, i) => (
                <li key={x.key} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_110px_140px_auto]">
                  <FormField label="Size / option" error={errors[`variant-${i}`]}><Input value={x.name ?? ''} onChange={(e) => setVariants((vs) => vs.map((y, k) => (k === i ? { ...y, name: e.target.value } : y)))} placeholder="Size 12" /></FormField>
                  <FormField label="SKU"><Input className="font-mono" value={x.sku ?? ''} onChange={(e) => setVariants((vs) => vs.map((y, k) => (k === i ? { ...y, sku: e.target.value.toUpperCase() } : y)))} /></FormField>
                  <FormField label="Net wt (g)"><Input inputMode="decimal" value={x.netWeight ?? ''} onChange={(e) => setVariants((vs) => vs.map((y, k) => (k === i ? { ...y, netWeight: e.target.value } : y)))} /></FormField>
                  <FormField label="Price ±"><AffixInput prefix="₹" inputMode="decimal" value={x.priceAdjustment ?? '0'} onChange={(e) => setVariants((vs) => vs.map((y, k) => (k === i ? { ...y, priceAdjustment: e.target.value } : y)))} /></FormField>
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove size" onClick={() => setVariants((vs) => vs.filter((_, k) => k !== i))}><Trash2 /></Button>
                </li>
              ))}
            </ul>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setVariants((vs) => [...vs, { key: crypto.randomUUID(), sku: `${v.sku || 'SKU'}-${vs.length + 1}`, name: '', priceAdjustment: '0' }])}>
              <Plus /> Add size
            </Button>
          </Section>
        </div>

        <aside className="space-y-6">
          <Section title="Visibility">
            <FormField label="Status">
              <SimpleSelect label="Status" value={v.status} onChange={(x) => set('status', x as ProductStatus)} options={(['DRAFT', 'ACTIVE', 'INACTIVE', ...(can('products.delete') ? ['ARCHIVED'] : [])] as ProductStatus[]).concat(v.status === 'OUT_OF_STOCK' ? ['OUT_OF_STOCK'] : []).map((s) => [s, PRODUCT_STATUS[s].label])} className="w-full" />
            </FormField>
            <div className="mt-4 space-y-3">
              <Toggle label="Visible in customer app" checked={v.visible} onChange={(x) => set('visible', x)} />
              <Toggle label="Featured product" checked={v.isFeatured} onChange={(x) => set('isFeatured', x)} />
              <Toggle label="New arrival" checked={v.isNewArrival} onChange={(x) => set('isNewArrival', x)} />
              <Toggle label="Best seller" checked={v.isBestSeller} onChange={(x) => set('isBestSeller', x)} />
            </div>
            <p className="mt-3 text-xs text-muted">Customers see the product only when it is Active and visible. Sold-out products switch to Out of stock automatically.</p>
          </Section>

          {product ? (
            <>
              <Section title="Current price">
                <dl className="divide-y divide-line">
                  {product.pricing.breakdown.mode === 'RATE_LINKED' && (
                    <>
                      <InfoRow label={`Gold rate (${product.purity})`} value={<Amount value={product.pricing.breakdown.goldRate} />} />
                      <InfoRow label="Metal value" value={<Amount value={product.pricing.breakdown.metalValue} />} />
                      <InfoRow label="Wastage" value={<Amount value={product.pricing.breakdown.wastage} />} />
                      <InfoRow label="GST" value={<Amount value={product.pricing.breakdown.tax} />} />
                    </>
                  )}
                  <InfoRow label="Selling price" value={<Amount value={product.pricing.price} />} />
                  {Number(product.pricing.discount) > 0 && <InfoRow label={product.pricing.offer?.title ?? 'Offer'} value={<Amount value={product.pricing.discount} sign="−" />} />}
                  <InfoRow label="Customer pays" value={<Amount value={product.pricing.finalPrice} />} strong />
                </dl>
                <p className="mt-2 text-xs text-muted">Recalculated when you save.</p>
              </Section>
              <Section title="Stock">
                {product.variants.filter((x) => x.status === 'ACTIVE').length ? (
                  <ul className="divide-y divide-line">
                    {product.variants.filter((x) => x.status === 'ACTIVE').map((x) => {
                      const inv = product.inventory.find((i) => i.variantId === x.id);
                      return (
                        <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                          <span>{x.name}</span>
                          <span className="flex items-center gap-2"><span className="font-semibold tabular">{inv?.quantity ?? 0}</span>{can('inventory.manage') && <Button type="button" size="sm" variant="ghost" onClick={() => setStockFor({ variantId: x.id, label: `${product.name} · ${x.name}`, quantity: inv?.quantity ?? 0 })}>Adjust</Button>}</span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="flex items-center justify-between">
                    <p className="font-display text-3xl font-semibold text-ink tabular">{baseStock?.quantity ?? 0}</p>
                    {can('inventory.manage') && <Button type="button" variant="outline" size="sm" onClick={() => setStockFor({ label: product.name, quantity: baseStock?.quantity ?? 0 })}>Adjust stock</Button>}
                  </div>
                )}
                <p className="mt-2 text-xs text-muted">Every change is recorded in the inventory history with a reason.</p>
              </Section>
            </>
          ) : (
            <Section title="Opening stock">
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Quantity" hint={variants.length ? 'Add stock per size after saving' : undefined}><Input inputMode="numeric" value={v.stockQuantity} onChange={text('stockQuantity')} disabled={!!variants.length} /></FormField>
                <FormField label="Low-stock alert at"><Input inputMode="numeric" value={v.lowStockThreshold} onChange={text('lowStockThreshold')} /></FormField>
              </div>
            </Section>
          )}
        </aside>
      </fieldset>

      {stockFor && product && <StockDialog productId={product.id} variantId={stockFor.variantId} label={stockFor.label} current={stockFor.quantity} onClose={() => setStockFor(null)} />}
      <ConfirmationDialog
        open={confirmArchive}
        onOpenChange={setConfirmArchive}
        title="Delete this product?"
        description="It disappears from the shop and from carts. Past orders keep their copy of the product details."
        confirmLabel="Delete product"
        tone="danger"
        loading={archive.isPending}
        onConfirm={() => void archive.mutateAsync().then(() => navigate('/admin/products', { replace: true }))}
      />
    </>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="font-display text-xl font-semibold text-ink">{title}</h2>
      {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      <div className="mt-4">{children}</div>
    </Card>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm text-ink-2">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
