import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/utils/cn';

export function PageHeader({
  title,
  eyebrow,
  description,
  actions,
  back,
  className,
}: {
  title: React.ReactNode;
  eyebrow?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: string | true;
  className?: string;
}) {
  const navigate = useNavigate();
  return (
    <header className={cn('mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        {back && (
          <button
            type="button"
            onClick={() => (back === true ? navigate(-1) : navigate(back))}
            className="no-print -ml-2 mb-3 inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] font-semibold text-muted transition-colors hover:text-ink"
          >
            <ArrowLeft className="size-4" /> Back
          </button>
        )}
        {eyebrow && <p className="eyebrow mb-2 text-brand-ink">{eyebrow}</p>}
        <h1 className="font-display text-[32px] font-semibold leading-[1.1] text-ink sm:text-[40px]">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p>}
      </div>
      {actions && <div className="no-print flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function SectionHeading({ title, eyebrow, action, className }: { title: React.ReactNode; eyebrow?: string; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-4 flex items-end justify-between gap-4', className)}>
      <div>
        {eyebrow && <p className="eyebrow mb-1.5">{eyebrow}</p>}
        <h2 className="font-display text-2xl font-semibold leading-tight text-ink">{title}</h2>
      </div>
      {action}
    </div>
  );
}

/** Label / value pair used in summaries and receipts. */
export function InfoRow({ label, value, className, strong }: { label: React.ReactNode; value: React.ReactNode; className?: string; strong?: boolean }) {
  return (
    <div className={cn('flex items-start justify-between gap-6 py-3', className)}>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={cn('text-right text-sm text-ink', strong ? 'font-semibold' : 'font-medium')}>{value}</dd>
    </div>
  );
}
