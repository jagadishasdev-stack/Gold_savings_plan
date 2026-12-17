import { useMemo } from 'react';
import { ShoppingBag, SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { FilterChips, SearchBar } from '@/components/common/search-filter';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ProductTile } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppConfig } from '@/features/app-config/api';
import { SimpleSelect } from '@/features/admin/components/branch-select';
import { useListParams } from '@/hooks/use-list-params';
import type { ProductCard } from '@/types/api';
import { useProducts, useShopCatalog, useToggleWishlist } from './api';

const SORTS: [string, string][] = [
  ['featured', 'Featured'],
  ['newest', 'Newest'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['popular', 'Most popular'],
];

const PRICE_BANDS: [string, string][] = [
  ['ALL', 'Any price'],
  ['0-25000', 'Under ₹25,000'],
  ['25000-75000', '₹25,000 – ₹75,000'],
  ['75000-200000', '₹75,000 – ₹2,00,000'],
  ['200000-', 'Above ₹2,00,000'],
];

/**
 * Jewellery catalogue. Filters live in the URL (shareable, and banners can deep
 * link with ?category=<slug> or ?collection=<slug>). Only products the admin has
 * made ACTIVE and visible come back from the API.
 */
export default function ShopPage() {
  const { data: config } = useAppConfig();
  const catalog = useShopCatalog();
  const { values, set } = useListParams<{ category: string; sub: string; collection: string; sort: string; metal: string; price: string; flag: string }>({
    category: '', sub: '', collection: '', sort: 'featured', metal: 'ALL', price: 'ALL', flag: '',
  });

  const categories = catalog.data?.categories ?? [];
  const findCat = (key: string) => categories.find((c) => c.slug === key || c.id === key);
  const category = findCat(values.category);
  const sub = category?.children?.find((c) => c.slug === values.sub || c.id === values.sub);
  const collection = catalog.data?.collections.find((c) => c.slug === values.collection || c.id === values.collection);
  const [minPrice, maxPrice] = values.price === 'ALL' ? [] : values.price.split('-');

  const filters = useMemo(
    () => ({
      search: values.search,
      categoryId: sub?.id ?? category?.id,
      collectionId: collection?.id,
      metal: values.metal === 'ALL' ? undefined : values.metal,
      minPrice: minPrice || undefined,
      maxPrice: maxPrice || undefined,
      sort: values.sort,
      featured: values.flag === 'featured',
      newArrival: values.flag === 'new',
      bestSeller: values.flag === 'best',
    }),
    [values, category?.id, sub?.id, collection?.id, minPrice, maxPrice],
  );
  // Wait for slugs to resolve before the first product query, so links never flash the full catalogue.
  const waiting = (!!values.category || !!values.collection) && catalog.isPending;
  const q = useProducts(filters);
  const wish = useToggleWishlist();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  const total = q.data?.pages[0]?.meta.total ?? 0;

  return (
    <>
      <PageHeader
        eyebrow={collection ? 'Collection' : config?.shopLabel ?? 'Shop'}
        title={collection?.name ?? sub?.name ?? category?.name ?? 'Jewellery'}
        description={collection?.description ?? category?.description ?? 'Hallmarked jewellery priced at today’s gold rate. Reserve online and complete your purchase at the showroom.'}
      />

      <FilterChips
        label="Category"
        className="mb-3"
        options={[{ value: '', label: 'All' }, ...categories.map((c) => ({ value: c.slug, label: c.name, count: c.productCount }))]}
        value={category?.slug ?? ''}
        onChange={(v) => set({ category: v, sub: '', collection: '' })}
      />
      {category?.children?.length ? (
        <FilterChips
          label="Sub-category"
          className="mb-5"
          options={[{ value: '', label: `All ${category.name.toLowerCase()}` }, ...category.children.filter((c) => c.productCount).map((c) => ({ value: c.slug, label: c.name, count: c.productCount }))]}
          value={sub?.slug ?? ''}
          onChange={(v) => set({ sub: v })}
        />
      ) : null}

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <SearchBar className="sm:w-72" placeholder="Search necklaces, bangles, SKU…" value={values.search} onChange={(v) => set({ search: v })} label="Search jewellery" />
        <Select value={values.sort} onValueChange={(v) => set({ sort: v })}>
          <SelectTrigger size="sm" className="sm:w-48" aria-label="Sort">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {SORTS.map(([v, l]) => (
              <SelectItem key={v} value={v}>
                {l}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <SimpleSelect label="Metal" value={values.metal} onChange={(v) => set({ metal: v })} options={[['ALL', 'All metals'], ['GOLD', 'Gold'], ['DIAMOND', 'Diamond'], ['SILVER', 'Silver'], ['PLATINUM', 'Platinum']]} />
        <SimpleSelect label="Price" value={values.price} onChange={(v) => set({ price: v })} options={PRICE_BANDS} className="sm:w-52" />
        <SimpleSelect label="Highlights" value={values.flag || 'ALL'} onChange={(v) => set({ flag: v === 'ALL' ? '' : v })} options={[['ALL', 'All pieces'], ['featured', 'Featured'], ['new', 'New arrivals'], ['best', 'Bestsellers']]} />
      </div>

      {q.isPending || waiting ? (
        <Grid>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i}>
              <Skeleton className="aspect-square rounded-xl" />
              <Skeleton className="mt-3 h-4 w-3/4" />
              <Skeleton className="mt-2 h-4 w-1/3" />
            </div>
          ))}
        </Grid>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={values.search || values.metal !== 'ALL' || values.price !== 'ALL' ? SlidersHorizontal : ShoppingBag}
          title="No jewellery matches these filters"
          description="Try a different category or clear the filters."
          action={<Button variant="outline" onClick={() => set({ category: '', sub: '', collection: '', metal: 'ALL', price: 'ALL', flag: '', search: '' })}>Clear filters</Button>}
        />
      ) : (
        <>
          <p className="mb-4 text-sm text-muted" aria-live="polite">
            {total} piece{total === 1 ? '' : 's'}
          </p>
          <Grid dim={q.isPlaceholderData}>
            {items.map((p) => (
              <ProductTile key={p.id} product={p} onWishlist={(x: ProductCard) => wish.mutate({ productId: x.id, wishlisted: x.wishlisted })} />
            ))}
          </Grid>
          {q.hasNextPage && (
            <div className="mt-10 flex justify-center">
              <Button variant="outline" onClick={() => q.fetchNextPage()} loading={q.isFetchingNextPage}>
                Show more
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function Grid({ children, dim }: { children: React.ReactNode; dim?: boolean }) {
  return <div className={`grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 ${dim ? 'opacity-60 transition-opacity' : ''}`}>{children}</div>;
}
