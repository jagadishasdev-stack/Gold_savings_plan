import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import type { CurrentGoldRates } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatDateTime, formatMoney, purityLabel } from '@/utils/format';

/**
 * Today's rates exactly as published by the store. If the store has not
 * published a rate, nothing is invented — the card says so.
 */
export function GoldRateCard({ data, loading, className, compact, linkTo = '/gold-rates' }: { data?: CurrentGoldRates; loading?: boolean; className?: string; compact?: boolean; linkTo?: string | null }) {
  return (
    <section className={cn('rounded-xl border border-line bg-surface p-5 shadow-soft sm:p-6', className)} aria-labelledby="gold-rate-title">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="eyebrow">Today&apos;s gold rate</p>
          <h2 id="gold-rate-title" className="mt-1 font-display text-2xl font-semibold text-ink">
            Price per gram
          </h2>
        </div>
        {linkTo && data?.rates.length ? (
          <Link to={linkTo} className="text-[13px] font-semibold text-brand-ink hover:underline">
            History
          </Link>
        ) : null}
      </div>

      {loading ? (
        <div className={cn('mt-5 grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
          {[0, 1, 2].slice(0, compact ? 2 : 3).map((i) => (
            <Skeleton key={i} className="h-[92px] rounded-lg" />
          ))}
        </div>
      ) : !data?.rates.length ? (
        <p className="mt-5 rounded-lg bg-surface-2 px-4 py-5 text-sm text-muted">Today&apos;s rates have not been published yet. Please check back shortly or contact the showroom.</p>
      ) : (
        <>
          <div className={cn('mt-5 grid gap-3', compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3')}>
            {data.rates
              .filter((r) => !compact || r.purity !== 'K18')
              .map((r) => {
                const change = r.change ? Number(r.change) : 0;
                const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
                return (
                  <div key={r.purity} className={cn('relative overflow-hidden rounded-lg border p-4', r.purity === 'K22' ? 'border-brand/40 bg-brand-soft/50' : 'border-line bg-surface-2/60')}>
                    <div className="flex items-center justify-between">
                      <span className="font-display text-lg font-semibold text-brand-ink">{purityLabel(r.purity)}</span>
                      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Gold</span>
                    </div>
                    <p className="mt-2 font-display text-[26px] font-semibold leading-none text-ink tabular">{formatMoney(r.ratePerGram)}</p>
                    {r.change !== null && r.change !== undefined && (
                      <p className={cn('mt-2 inline-flex items-center gap-0.5 text-xs font-semibold tabular', change > 0 ? 'text-success' : change < 0 ? 'text-danger' : 'text-muted')}>
                        <Icon className="size-3.5" />
                        {formatMoney(Math.abs(change))} {r.changePercent ? `(${Math.abs(Number(r.changePercent)).toFixed(2)}%)` : ''}
                      </p>
                    )}
                  </div>
                );
              })}
          </div>
          {data.lastUpdated && <p className="mt-4 text-xs text-muted">Last updated {formatDateTime(data.lastUpdated)} · Rates set by the store</p>}
        </>
      )}
    </section>
  );
}
