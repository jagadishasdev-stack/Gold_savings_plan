import { Gem } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { EmptyState, ErrorState } from '@/components/common/states';
import { SchemeCard } from '@/components/domain/scheme-card';
import { Skeleton } from '@/components/ui/skeleton';
import { useSchemes } from './api';

export default function SchemesPage() {
  const q = useSchemes();
  return (
    <>
      <PageHeader
        eyebrow="Savings schemes"
        title="Explore Savings Schemes"
        description="Save a fixed amount every month and redeem your savings towards jewellery at maturity. Every figure below comes straight from the store's scheme rules."
      />
      {q.isPending ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[440px] rounded-xl" />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={Gem} title="No savings schemes are available right now." description="Please check back soon, or contact the showroom for upcoming plans." />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.items.map((s) => (
            <SchemeCard key={s.id} scheme={s} />
          ))}
        </div>
      )}
    </>
  );
}
