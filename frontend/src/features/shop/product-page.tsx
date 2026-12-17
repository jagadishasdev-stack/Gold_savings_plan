import { useEffect, useState } from 'react';
import { Check, Heart, Info, MapPin, MessageCircle, Phone, ShoppingBag, ZoomIn } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '@/api/errors';
import { Amount } from '@/components/common/amount';
import { InfoRow, PageHeader, SectionHeading } from '@/components/common/page';
import { ErrorState } from '@/components/common/states';
import { Badge } from '@/components/common/status-badge';
import { PriceTag, ProductTile } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useBranding } from '@/hooks/use-branding';
import type { ProductDetail } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatMoney } from '@/utils/format';
import { useAddToCart, useProduct, useToggleWishlist } from './api';

export default function ProductPage() {
  const { id } = useParams();
  const q = useProduct(id);
  if (q.isPending) {
    return (
      <div className="grid gap-8 lg:grid-cols-2">
        <Skeleton className="aspect-square rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  return <Product p={q.data} />;
}

function Product({ p }: { p: ProductDetail }) {
  const navigate = useNavigate();
  const { supportPhone, whatsappNumber, storeName } = useBranding();
  const [imageIndex, setImageIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [variantId, setVariantId] = useState<string | undefined>(p.variants.find((v) => v.inStock)?.id);
  const [variantError, setVariantError] = useState<string>();
  const add = useAddToCart();
  const wish = useToggleWishlist();
  useEffect(() => setImageIndex(0), [p.id]);

  const variant = p.variants.find((v) => v.id === variantId);
  const pricing = variant?.pricing ?? p.pricing;
  const inStock = variant ? variant.inStock : p.inStock;
  const image = p.images[imageIndex]?.url ?? p.images[0]?.url;
  const b = pricing.breakdown;

  const addToCart = async (thenCheckout: boolean) => {
    if (p.variants.length && !variantId) return setVariantError('Choose a size first');
    try {
      await add.mutateAsync({ productId: p.id, variantId, quantity: 1 });
      if (thenCheckout) navigate('/checkout');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VARIANT_REQUIRED') setVariantError(e.message);
    }
  };

  const phone = p.branch?.phone ?? supportPhone;
  const whatsapp = whatsappNumber?.replace(/\D/g, '');
  const enquiry = encodeURIComponent(`Hello ${storeName}, I would like to know more about ${p.name} (${variant?.sku ?? p.sku}).`);

  return (
    <>
      <PageHeader back className="mb-4" title={<span className="sr-only">{p.name}</span>} />
      <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12">
        {/* Gallery */}
        <div>
          <button
            type="button"
            onClick={() => image && setZoom(true)}
            className="group relative block aspect-square w-full overflow-hidden rounded-xl border border-line bg-surface-2"
            aria-label="Zoom image"
          >
            {image && <img src={image} alt={p.images[imageIndex]?.alt ?? p.name} className="size-full object-cover transition-transform duration-700 ease-luxe group-hover:scale-[1.04]" />}
            <span className="absolute bottom-3 right-3 flex size-9 items-center justify-center rounded-full bg-surface/90 text-ink shadow-soft">
              <ZoomIn className="size-4" />
            </span>
          </button>
          {p.images.length > 1 && (
            <div className="mt-3 flex gap-2 overflow-x-auto" role="tablist" aria-label="Product images">
              {p.images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  role="tab"
                  aria-selected={i === imageIndex}
                  onClick={() => setImageIndex(i)}
                  className={cn('size-20 shrink-0 overflow-hidden rounded-lg border-2 bg-surface-2', i === imageIndex ? 'border-brand' : 'border-transparent opacity-70 hover:opacity-100')}
                >
                  <img src={img.url} alt="" className="size-full object-cover" />
                </button>
              ))}
            </div>
          )}
          {p.videoUrl && (
            <video src={p.videoUrl} controls muted playsInline className="mt-4 w-full rounded-xl border border-line" aria-label={`${p.name} video`} />
          )}
        </div>

        {/* Summary */}
        <div>
          <p className="eyebrow text-brand-ink">{[p.category?.name, p.subcategory?.name].filter(Boolean).join(' · ')}</p>
          <h1 className="mt-2 font-display text-[34px] font-semibold leading-[1.1] text-ink sm:text-[40px]">{p.name}</h1>
          <p className="mt-1 font-mono text-xs text-muted">SKU {variant?.sku ?? p.sku}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {p.purity && <Badge tone="brand" dot={false}>{p.purity}</Badge>}
            {p.isNewArrival && <Badge tone="info" dot={false}>New arrival</Badge>}
            {p.isBestSeller && <Badge tone="success" dot={false}>Bestseller</Badge>}
            {p.collection && <Badge tone="neutral" dot={false}>{p.collection.name}</Badge>}
          </div>

          <PriceTag pricing={pricing} size="lg" className="mt-5" />
          <p className="mt-1 text-xs text-muted">
            {b.mode === 'RATE_LINKED'
              ? `Includes ${Number(b.taxPercent)}% GST. Price follows today's ${p.purity} gold rate (${formatMoney(b.goldRate)}/g) and may change with the rate.`
              : `Inclusive of taxes.`}
          </p>

          {p.variants.length > 0 && (
            <fieldset className="mt-6">
              <legend className="text-sm font-semibold text-ink">Size</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {p.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!v.inStock}
                    onClick={() => {
                      setVariantId(v.id);
                      setVariantError(undefined);
                    }}
                    aria-pressed={v.id === variantId}
                    className={cn(
                      'rounded-full border px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:line-through disabled:opacity-40',
                      v.id === variantId ? 'border-brand bg-brand-soft text-ink' : 'border-line-strong text-ink-2 hover:border-brand',
                    )}
                  >
                    {v.name}
                  </button>
                ))}
              </div>
              {variantError && <p role="alert" className="mt-2 text-xs font-medium text-danger">{variantError}</p>}
            </fieldset>
          )}

          <p className={cn('mt-5 flex items-center gap-2 text-sm font-semibold', inStock ? 'text-success' : 'text-muted')}>
            {inStock ? <Check className="size-4" /> : <Info className="size-4" />}
            {inStock ? 'In stock · reserve online, pay at the showroom' : 'Currently unavailable online'}
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <Button size="lg" disabled={!inStock} loading={add.isPending} onClick={() => void addToCart(false)}>
              <ShoppingBag /> Add to cart
            </Button>
            <Button size="lg" variant="gold" disabled={!inStock} onClick={() => void addToCart(true)}>
              Buy now
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {phone && (
              <Button asChild variant="outline" size="sm">
                <a href={`tel:${phone.replace(/\s/g, '')}`}>
                  <Phone /> Contact showroom
                </a>
              </Button>
            )}
            {whatsapp && (
              <Button asChild variant="outline" size="sm">
                <a href={`https://wa.me/${whatsapp}?text=${enquiry}`} target="_blank" rel="noreferrer">
                  <MessageCircle /> WhatsApp
                </a>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => wish.mutate({ productId: p.id, wishlisted: p.wishlisted })} aria-pressed={p.wishlisted}>
              <Heart className={p.wishlisted ? 'fill-danger text-danger' : undefined} /> {p.wishlisted ? 'Saved' : 'Save'}
            </Button>
          </div>

          <Card className="mt-8 px-5">
            <dl className="divide-y divide-line">
              {p.purity && <InfoRow label="Purity" value={p.purity} />}
              {p.grossWeight && <InfoRow label="Gross weight" value={`${Number(p.grossWeight)} g`} />}
              {(variant?.netWeight ?? p.netWeight) && <InfoRow label="Net weight" value={`${Number(variant?.netWeight ?? p.netWeight)} g`} />}
              {p.stoneWeight && <InfoRow label="Stone weight" value={`${Number(p.stoneWeight)} g`} />}
              {b.mode === 'RATE_LINKED' && (
                <>
                  <InfoRow label="Gold value" value={<Amount value={b.metalValue} />} />
                  {Number(b.wastage) > 0 && <InfoRow label="Wastage (VA)" value={<Amount value={b.wastage} />} />}
                  {Number(b.making) > 0 && <InfoRow label="Making charges" value={<Amount value={b.making} />} />}
                  {Number(b.stones) > 0 && <InfoRow label="Stone charges" value={<Amount value={b.stones} />} />}
                  {Number(b.other) > 0 && <InfoRow label="Other charges" value={<Amount value={b.other} />} />}
                  <InfoRow label={`GST (${Number(b.taxPercent)}%)`} value={<Amount value={b.tax} />} />
                </>
              )}
              {Number(pricing.discount) > 0 && <InfoRow label={pricing.offer?.title ?? 'Offer'} value={<Amount value={pricing.discount} sign="−" className="text-success" />} />}
              <InfoRow label="You pay" value={<Amount value={pricing.finalPrice} />} strong />
            </dl>
          </Card>
          {p.branch && (
            <p className="mt-4 flex items-start gap-2 text-sm text-muted">
              <MapPin className="mt-0.5 size-4 shrink-0 text-brand-ink" /> Available at our {p.branch.name} showroom, {p.branch.city}
            </p>
          )}
          <p className="mt-4 text-xs leading-relaxed text-muted">
            Final billing uses the exact weight and the gold rate on the day of purchase. All gold jewellery is BIS hallmarked. Online orders are confirmed by the showroom before pickup.{' '}
            <Link to="/profile/policies/refund" className="font-semibold text-brand-ink underline">Refund policy</Link>
          </p>
        </div>
      </div>

      {p.description && (
        <section className="mt-12 max-w-3xl">
          <SectionHeading title="Description" />
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{p.description}</p>
        </section>
      )}

      {p.related.length > 0 && (
        <section className="mt-14">
          <SectionHeading eyebrow="You may also like" title="Related pieces" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
            {p.related.slice(0, 4).map((r) => (
              <ProductTile key={r.id} product={r} onWishlist={(x) => wish.mutate({ productId: x.id, wishlisted: x.wishlisted })} />
            ))}
          </div>
        </section>
      )}

      <Dialog open={zoom} onOpenChange={setZoom}>
        <DialogContent size="xl" className="!p-2">
          <DialogTitle className="sr-only">{p.name}</DialogTitle>
          {image && <img src={image} alt={p.name} className="max-h-[85dvh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
}
