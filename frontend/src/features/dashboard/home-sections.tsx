import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Bell, Clock, Gift, MapPin, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '@/components/common/page';
import { ProductTile } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppConfig } from '@/features/app-config/api';
import { useNotifications } from '@/features/notifications/api';
import { useProductRail, useShopCatalog, useToggleWishlist, type ProductFilters } from '@/features/shop/api';
import { useBranding, usePublicConfig } from '@/hooks/use-branding';
import { Page, Reward, useFamilyQuery } from '@/features/family/api';
import type { Banner } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatRelative } from '@/utils/format';

const isInternal = (href: string) => href.startsWith('/');

/** Admin-managed promotional banners (active + in schedule), rotating every few seconds. */
export function BannerCarousel({ banners }: { banners: Banner[] }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduce || banners.length < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % banners.length), 6000);
    return () => clearInterval(t);
  }, [reduce, banners.length]);
  const b = banners[i % banners.length];
  const cta = b.ctaLink && b.ctaText;
  return (
    <section aria-roledescription="carousel" aria-label="Promotions" className="relative isolate overflow-hidden rounded-xl bg-night text-on-night shadow-lift">
      <AnimatePresence initial={false} mode="popLayout">
        <motion.picture key={b.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.8 }} className="absolute inset-0 -z-10">
          {b.desktopImageUrl && <source media="(min-width: 768px)" srcSet={b.desktopImageUrl} />}
          {b.mobileImageUrl && <source media="(max-width: 767px)" srcSet={b.mobileImageUrl} />}
          <img src={b.imageUrl} alt="" className="size-full object-cover opacity-80" />
        </motion.picture>
      </AnimatePresence>
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-night via-night/60 to-transparent" aria-hidden />
      <div className="flex min-h-[220px] flex-col justify-end p-6 sm:min-h-[280px] sm:p-9">
        <AnimatePresence mode="wait">
          <motion.div key={b.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }} className="max-w-lg">
            {b.subtitle && <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-brand-on-night">{b.subtitle}</p>}
            <h2 className="mt-2 font-display text-[30px] font-semibold leading-[1.1] sm:text-[40px]">{b.title ?? b.name}</h2>
            {cta && (
              <Button asChild variant="gold" className="mt-5">
                {isInternal(b.ctaLink!) ? <Link to={b.ctaLink!}>{b.ctaText} <ArrowRight /></Link> : <a href={b.ctaLink!} target="_blank" rel="noopener noreferrer">{b.ctaText} <ArrowRight /></a>}
              </Button>
            )}
          </motion.div>
        </AnimatePresence>
        {banners.length > 1 && (
          <div className="mt-5 flex gap-1.5" role="tablist" aria-label="Choose promotion">
            {banners.map((x, k) => (
              <button key={x.id} type="button" role="tab" aria-selected={k === i} aria-label={x.name} onClick={() => setI(k)} className={cn('h-[3px] rounded-full transition-all', k === i ? 'w-8 bg-brand-on-night' : 'w-4 bg-white/30')} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function ShopCategories() {
  const { data: config } = useAppConfig();
  const q = useShopCatalog();
  const cats = q.data?.categories.filter((c) => c.productCount + (c.children ?? []).reduce((n, x) => n + x.productCount, 0) > 0) ?? [];
  const tiles = [...cats.flatMap((c) => (c.children?.length ? c.children.filter((x) => x.productCount) : [c]))].slice(0, 8);
  if (q.isSuccess && !tiles.length) return null;
  return (
    <section>
      <SectionHeading eyebrow={config?.shopLabel ?? 'Shop'} title="Shop by category" action={<Link to="/shop" className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>} />
      <div className="scrollbar-none -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0 lg:grid-cols-8">
        {q.isPending
          ? Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-24 w-24 shrink-0 rounded-xl sm:w-auto" />)
          : tiles.map((c) => {
              const parent = cats.find((p) => p.children?.some((x) => x.id === c.id));
              const href = parent ? `/shop?category=${parent.slug}&sub=${c.slug}` : `/shop?category=${c.slug}`;
              return (
                <Link key={c.id} to={href} className="flex w-24 shrink-0 flex-col items-center gap-2 rounded-xl border border-line bg-surface px-2 py-4 text-center transition-colors hover:border-brand sm:w-auto">
                  <span className="flex size-11 items-center justify-center rounded-full bg-brand-soft font-display text-lg font-semibold text-brand-ink" aria-hidden>
                    {c.imageUrl ? <img src={c.imageUrl} alt="" className="size-full rounded-full object-cover" /> : c.name.charAt(0)}
                  </span>
                  <span className="text-[12px] font-semibold leading-tight text-ink-2">{c.name}</span>
                </Link>
              );
            })}
      </div>
    </section>
  );
}

export function ProductRail({ title, eyebrow, filters }: { title: string; eyebrow: string; filters: ProductFilters }) {
  const q = useProductRail(filters, 8);
  const wish = useToggleWishlist();
  if (q.isSuccess && !q.data.length) return null;
  return (
    <section>
      <SectionHeading eyebrow={eyebrow} title={title} action={<Link to={`/shop?${filters.featured ? 'flag=featured' : 'sort=newest'}`} className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>} />
      <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:px-0 lg:grid-cols-4">
        {q.isPending
          ? Array.from({ length: 4 }, (_, k) => <Skeleton key={k} className="aspect-square w-[62%] shrink-0 rounded-xl sm:w-auto" />)
          : q.data?.slice(0, 4).map((p) => <ProductTile key={p.id} product={p} className="w-[62%] shrink-0 snap-start sm:w-auto" onWishlist={(x) => wish.mutate({ productId: x.id, wishlisted: x.wishlisted })} />)}
      </div>
    </section>
  );
}

export function LatestNotifications() {
  const q = useNotifications(false);
  const items = q.data?.pages[0]?.items.slice(0, 3) ?? [];
  if (q.isSuccess && !items.length) return null;
  return (
    <section>
      <SectionHeading eyebrow="Updates" title="Latest notifications" action={<Link to="/notifications" className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>} />
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((n) => (
          <li key={n.id} className="flex items-start gap-3 p-4">
            <Bell className={cn('mt-0.5 size-4 shrink-0', n.readAt ? 'text-muted' : 'text-brand-ink')} />
            <span className="min-w-0 flex-1">
              <span className={cn('block text-sm', n.readAt ? 'text-ink-2' : 'font-semibold text-ink')}>{n.title}</span>
              <span className="block truncate text-xs text-muted">{n.body}</span>
            </span>
            <span className="shrink-0 text-xs text-muted">{formatRelative(n.createdAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function BranchInfo() {
  const { branches } = useBranding();
  const { data: config } = useAppConfig();
  const b = branches.find((x) => x.id === config?.defaultBranchId) ?? branches[0];
  if (!b) return null;
  return (
    <section className="rounded-xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      <p className="eyebrow">Visit us</p>
      <h2 className="mt-1 font-display text-2xl font-semibold text-ink">{b.name}</h2>
      <p className="mt-3 flex items-start gap-2 text-sm text-ink-2"><MapPin className="mt-0.5 size-4 shrink-0 text-brand-ink" />{b.address}, {b.city} {b.pincode}</p>
      {b.openingHours && <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-2"><Clock className="size-4 text-brand-ink" />{b.openingHours}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {b.phone && <Button asChild variant="outline" size="sm"><a href={`tel:${b.phone.replace(/\s/g, '')}`}><Phone /> Call showroom</a></Button>}
        {b.mapUrl && <Button asChild variant="outline" size="sm"><a href={b.mapUrl} target="_blank" rel="noreferrer"><MapPin /> Directions</a></Button>}
        {branches.length > 1 && <Button asChild variant="ghost" size="sm"><Link to="/profile/contact">All showrooms</Link></Button>}
      </div>
    </section>
  );
}

/** Admin-curated customer testimonials (App control → Content). Hidden when there are none. */
export function Testimonials() {
  const { data } = usePublicConfig();
  const items = data?.settings.testimonials ?? [];
  if (!items.length) return null;
  return (
    <section aria-label="What our customers say">
      <SectionHeading eyebrow="In their words" title="Trusted by families" />
      <div className="scrollbar-none -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:px-0 lg:grid-cols-3">
        {items.map((t, i) => (
          <figure key={`${t.name}-${i}`} className="w-[80%] shrink-0 snap-start rounded-xl border border-line bg-surface p-5 shadow-soft sm:w-auto">
            {t.rating && <p className="text-brand" aria-label={`${t.rating} out of 5`}>{'★'.repeat(t.rating)}<span className="text-line-strong">{'★'.repeat(5 - t.rating)}</span></p>}
            <blockquote className="mt-2 font-display text-lg leading-snug text-ink">“{t.quote}”</blockquote>
            <figcaption className="mt-4 text-sm text-muted"><span className="font-semibold text-ink-2">{t.name}</span>{t.location && ` · ${t.location}`}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

/** The customer's most recent family rewards; hidden until they have earned one. */
export function RewardsHighlight() {
  const q = useFamilyQuery<Page<Reward & { group: { id: string; name: string } }>>('/family/rewards?limit=3');
  if (!q.data?.items.length) return null;
  return (
    <section aria-label="Your rewards">
      <SectionHeading eyebrow="Earned together" title="Your rewards" action={<Link to="/family/rewards" className="text-sm font-semibold text-brand-ink hover:underline">View all</Link>} />
      <div className="grid gap-4 sm:grid-cols-3">
        {q.data.items.map((r) => (
          <Link key={r.id} to={`/family/${r.group.id}`} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-brand/60">
            <Gift className="mt-0.5 size-5 shrink-0 text-brand" strokeWidth={1.6} />
            <span>
              <span className="block font-semibold text-ink">{r.giftSnapshot.name}</span>
              <span className="text-xs text-muted">{r.group.name} · {r.status.toLowerCase()}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
