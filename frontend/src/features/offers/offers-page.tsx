import { CalendarClock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PageHeader } from '@/components/common/page';
import { EmptyState, ErrorState } from '@/components/common/states';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/utils/format';
import { useOffers } from './api';

export default function OffersPage() {
  const q = useOffers();
  return (
    <>
      <PageHeader eyebrow="For our members" title="Offers" description="Current promotions and member events from the showroom." />
      {q.isPending ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="aspect-[4/5] rounded-xl" />)}</div>
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => q.refetch()} />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={Sparkles} title="No offers right now" description="Check back soon for festive offers and member events." />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {q.data.items.map((o) => (
            <Link key={o.id} to={`/offers/${o.id}`} className="group relative block aspect-[4/5] overflow-hidden rounded-xl bg-night">
              {o.imageUrl && <img src={o.imageUrl} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-85 transition-transform duration-[1.2s] ease-luxe group-hover:scale-105" />}
              <div className="absolute inset-0 bg-gradient-to-t from-night via-night/30 to-transparent" />
              <div className="absolute inset-x-5 bottom-5 text-on-night">
                {o.subtitle && <p className="text-[10.5px] font-semibold uppercase tracking-[0.22em] text-brand-on-night">{o.subtitle}</p>}
                <p className="mt-1.5 font-display text-2xl font-semibold leading-tight">{o.title}</p>
                {o.validTo && (
                  <p className="mt-2 inline-flex items-center gap-1 text-xs text-on-night/70">
                    <CalendarClock className="size-3.5" /> Until {formatDate(o.validTo)}
                  </p>
                )}
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
