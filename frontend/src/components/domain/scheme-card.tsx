import { ArrowUpRight, CalendarDays, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Amount } from '@/components/common/amount';
import type { Scheme } from '@/types/api';
import { cn } from '@/utils/cn';
import { formatMoney } from '@/utils/format';

/** Scheme summary card: every figure shown is computed by the API. */
export function SchemeCard({ scheme, className }: { scheme: Scheme; className?: string }) {
  const unit = scheme.frequency === 'WEEKLY' ? 'week' : 'month';
  const monetary = scheme.benefits.filter((b) => b.type !== 'INFORMATIONAL');
  return (
    <Link
      to={`/schemes/${scheme.id}`}
      className={cn('group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-soft transition-[box-shadow,border-color,transform] duration-300 ease-luxe hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift', className)}
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-night">
        {scheme.imageUrl && (
          <img src={scheme.imageUrl} alt="" loading="lazy" decoding="async" className="size-full object-cover opacity-90 transition-transform duration-[1.2s] ease-luxe group-hover:scale-[1.04]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-night/85 via-night/20 to-transparent" />
        <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3 text-on-night">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.24em] text-brand-on-night">{scheme.installmentCount} {unit}s</p>
            <h3 className="mt-1 font-display text-[26px] font-semibold leading-tight">{scheme.name}</h3>
          </div>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 backdrop-blur transition-colors group-hover:border-brand group-hover:bg-brand group-hover:text-on-brand">
            <ArrowUpRight className="size-4" />
          </span>
        </div>
        {scheme.isFeatured && (
          <span className="absolute left-4 top-4 inline-flex items-center gap-1 rounded-full bg-surface/90 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-brand-ink backdrop-blur">
            <Sparkles className="size-3" /> Featured
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-5">
        {scheme.tagline && <p className="text-sm leading-relaxed text-muted">{scheme.tagline}</p>}
        <div className="mt-4 grid grid-cols-2 gap-4 border-y border-line py-4">
          <div>
            <p className="eyebrow">{scheme.contributionModel==='FLEXIBLE_CONTRIBUTION'?'Suggested contribution':'Installment'}</p>
            <p className="mt-1.5 text-ink">
              <Amount value={scheme.installmentAmount} className="font-display text-2xl" />
              <span className="text-sm text-muted"> / {scheme.contributionModel==='FLEXIBLE_CONTRIBUTION'?'contribution':unit}</span>
            </p>
          </div>
          <div>
            <p className="eyebrow">{scheme.contributionModel==='FLEXIBLE_CONTRIBUTION'?'First contribution':'Total contribution'}</p>
            <p className="mt-1.5">
              <Amount value={scheme.totalContribution} className="font-display text-2xl text-ink" />
            </p>
          </div>
        </div>
        <ul className="mt-4 space-y-2">
          {monetary.slice(0, 2).map((b) => (
            <li key={b.title} className="flex items-start gap-2.5 text-sm text-ink-2">
              <span className="mt-[7px] size-1.5 shrink-0 rotate-45 bg-brand" aria-hidden />
              {b.title}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center justify-between gap-3 pt-5 text-[13px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="size-3.5" /> From {formatMoney(scheme.minInstallmentAmount)} / {unit}
          </span>
          <span className="font-semibold text-brand-ink group-hover:underline">View scheme</span>
        </div>
      </div>
    </Link>
  );
}
