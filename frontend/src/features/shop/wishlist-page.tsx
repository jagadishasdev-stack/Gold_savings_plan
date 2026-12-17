import { Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/page';
import { EmptyState, ErrorState } from '@/components/common/states';
import { ProductTile } from '@/components/domain/product-card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToggleWishlist, useWishlist } from './api';

export default function WishlistPage() {
  const q = useWishlist();
  const wish = useToggleWishlist();
  return (
    <>
      <PageHeader eyebrow="Shopping" title="Wishlist" description="Pieces you have saved. Prices update with today’s gold rate." />
      {q.isPending ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-square rounded-xl" />)}</div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState icon={Heart} title="Nothing saved yet" description="Tap the heart on any piece to save it here." action={<Button asChild><Link to="/shop">Browse jewellery</Link></Button>} />
      ) : (
        <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {q.data.map((w) => (
            <ProductTile key={w.id} product={w.product} onWishlist={(p) => wish.mutate({ productId: p.id, wishlisted: p.wishlisted })} />
          ))}
        </div>
      )}
    </>
  );
}
