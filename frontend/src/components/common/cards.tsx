import type { LucideIcon } from 'lucide-react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { cn } from '@/utils/cn';

/**
 * The signature dark card: deep charcoal with a fine gold hairline and optional
 * jewellery image fading in from the right. Used for the primary savings summary.
 */
export function GoldCard({ children, image, className }: { children: React.ReactNode; image?: string | null; className?: string }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
      className={cn('relative isolate overflow-hidden rounded-xl bg-night text-on-night shadow-lift', className)}
    >
      <div className="absolute inset-0 -z-10 bg-[radial-gradient(120%_90%_at_100%_0%,color-mix(in_oklab,var(--brand)_22%,transparent),transparent_55%)]" aria-hidden />
      {image && (
        <div className="absolute inset-y-0 right-0 -z-10 w-[62%] sm:w-1/2" aria-hidden>
          <img src={image} alt="" className="size-full object-cover opacity-55" loading="eager" decoding="async" />
          <div className="absolute inset-0 bg-gradient-to-r from-night via-night/80 to-night/10" />
          <div className="absolute inset-0 bg-gradient-to-t from-night/90 via-transparent to-transparent" />
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px hairline-gold" aria-hidden />
      <div className="pointer-events-none absolute inset-[6px] rounded-[12px] border border-brand/15" aria-hidden />
      {children}
    </motion.section>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
  to,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  to?: string;
  className?: string;
}) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{label}</p>
        {Icon && (
          <span
            className={cn(
              'flex size-9 items-center justify-center rounded-full',
              tone === 'warning' ? 'bg-warning-soft text-warning' : tone === 'danger' ? 'bg-danger-soft text-danger' : tone === 'success' ? 'bg-success-soft text-success' : 'bg-brand-soft text-brand-ink',
            )}
          >
            <Icon className="size-4" strokeWidth={1.8} />
          </span>
        )}
      </div>
      <div className="mt-3 font-display text-[30px] font-semibold leading-none text-ink tabular">{value}</div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </>
  );
  const cls = cn('block rounded-xl border border-line bg-surface p-5 shadow-soft', to && 'transition-[box-shadow,border-color] hover:border-line-strong hover:shadow-lift', className);
  return to ? (
    <Link to={to} className={cls}>
      {content}
    </Link>
  ) : (
    <div className={cls}>{content}</div>
  );
}

/** Round icon action used for quick actions on the home screen. */
export function QuickAction({ icon: Icon, label, to, onClick }: { icon: LucideIcon; label: string; to?: string; onClick?: () => void }) {
  const inner = (
    <>
      <span className="flex size-14 items-center justify-center rounded-full border border-line bg-surface shadow-soft transition-all duration-300 ease-luxe group-hover:-translate-y-0.5 group-hover:border-brand group-hover:shadow-lift">
        <Icon className="size-[22px] text-brand-ink" strokeWidth={1.5} />
      </span>
      <span className="text-center text-[12px] font-semibold leading-tight text-ink-2">{label}</span>
    </>
  );
  const cls = 'group flex flex-col items-center gap-2.5 rounded-lg p-1 focus-visible:outline-offset-4';
  return to ? (
    <Link to={to} className={cls}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      {inner}
    </button>
  );
}
