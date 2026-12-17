import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import { Badge } from '@/components/common/status-badge';
import type { ProductCard as Product, ProductPrice } from '@/types/api';
import { cn } from '@/utils/cn';

/** Price with MRP strike-through and the promotion that applies, all as computed by the server. */
export function PriceTag({ pricing, size = 'md', className }: { pricing: ProductPrice; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const compare = Number(pricing.discount) > 0 ? pricing.price : pricing.mrp;
  return (
    <div className={cn('flex flex-wrap items-baseline gap-x-2 gap-y-0.5', className)}>
      <Amount value={pricing.finalPrice} className={cn('text-ink', size === 'lg' ? 'font-display text-[32px] font-semibold' : size === 'md' ? 'text-[15px]' : 'text-sm')} />
      {compare && Number(compare) > Number(pricing.finalPrice) && <Amount value={compare} className="text-xs font-medium text-muted line-through" />}
      {pricing.offer && <span className="text-[11px] font-semibold text-success">{pricing.offer.title}</span>}
    </div>
  );
}

export function ProductTile({ product, onWishlist, className }: { product: Product; onWishlist?: (p: Product) => void; className?: string }) {
  const image = product.images[0]?.url;
  const hover = product.images[1]?.url;
  return (
    <article className={cn('group relative flex flex-col', className)}>
      <Link to={`/shop/products/${product.id}`} className="relative block aspect-square overflow-hidden rounded-xl border border-line bg-surface-2">
        {image ? (
          <>
            <img src={image} alt={product.images[0]?.alt ?? product.name} loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-[1.2s] ease-luxe group-hover:scale-105" />
            {hover && <img src={hover} alt="" aria-hidden loading="lazy" className="absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
          </>
        ) : (
          <span className="absolute inset-0 flex items-center justify-center text-xs text-muted">No image</span>
        )}
        <span className="absolute left-3 top-3 flex flex-col items-start gap-1">
          {!product.inStock && <Badge tone="neutral" dot={false}>Sold out</Badge>}
          {product.inStock && product.pricing.offer && <Badge tone="success" dot={false}>Offer</Badge>}
          {product.isNewArrival && <Badge tone="brand" dot={false}>New</Badge>}
          {product.isBestSeller && <Badge tone="info" dot={false}>Bestseller</Badge>}
        </span>
      </Link>
      {onWishlist && (
        <button
          type="button"
          onClick={() => onWishlist(product)}
          className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full bg-surface/90 shadow-soft backdrop-blur transition-transform hover:scale-105"
          aria-label={product.wishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          aria-pressed={product.wishlisted}
        >
          <Heart className={cn('size-4', product.wishlisted ? 'fill-danger text-danger' : 'text-ink')} />
        </button>
      )}
      <Link to={`/shop/products/${product.id}`} className="mt-3 block">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
          {[product.purity, product.netWeight && `${Number(product.netWeight)} g`].filter(Boolean).join(' · ')}
        </p>
        <h3 className="mt-1 line-clamp-2 font-display text-lg font-semibold leading-snug text-ink">{product.name}</h3>
        <PriceTag pricing={product.pricing} className="mt-1.5" />
      </Link>
    </article>
  );
}
