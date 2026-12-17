import { CalendarClock } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { formatDate, formatMoney } from '@/utils/format';
import { useOffer } from './api';

export default function OfferPage() {
  const { id } = useParams();
  const q = useOffer(id);
  if (q.isPending) return <CardSkeleton />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  const o = q.data;
  const internal = o.ctaUrl?.startsWith('/');
  return (
    <article className="mx-auto max-w-3xl">
      <div className="relative -mx-4 aspect-[16/10] overflow-hidden bg-night sm:mx-0 sm:rounded-2xl">
        {o.imageUrl && <img src={o.imageUrl} alt="" className="size-full object-cover" />}
      </div>
      <div className="mt-8">
        {o.subtitle && <p className="eyebrow text-brand-ink">{o.subtitle}</p>}
        <h1 className="mt-2 font-display text-[40px] font-semibold leading-tight text-ink">{o.title}</h1>
        {o.validTo && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm text-muted">
            <CalendarClock className="size-4" /> Valid until {formatDate(o.validTo)}
          </p>
        )}
        {o.discountType && o.discountType !== 'NONE' && (
          <p className="mt-4 inline-flex rounded-full bg-success-soft px-3 py-1 text-sm font-semibold text-success">
            {o.discountType === 'PERCENT' ? `${Number(o.discountValue)}% off` : `${formatMoney(o.discountValue)} off`} · applied automatically at checkout
          </p>
        )}
        <p className="mt-6 whitespace-pre-line text-[16px] leading-[1.75] text-ink-2">{o.description}</p>
        {o.terms && (
          <details className="mt-6 rounded-lg border border-line bg-surface p-4 text-sm text-muted">
            <summary className="cursor-pointer font-semibold text-ink">Terms &amp; conditions</summary>
            <p className="mt-2 whitespace-pre-line">{o.terms}</p>
          </details>
        )}
        {o.ctaUrl && o.ctaLabel && (
          <Button asChild variant="gold" size="lg" className="mt-8">
            {internal ? <Link to={o.ctaUrl}>{o.ctaLabel}</Link> : <a href={o.ctaUrl} target="_blank" rel="noopener noreferrer">{o.ctaLabel}</a>}
          </Button>
        )}
      </div>
    </article>
  );
}
