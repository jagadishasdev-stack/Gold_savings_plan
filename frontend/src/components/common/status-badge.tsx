import type { Tone } from '@/constants/status';
import { cn } from '@/utils/cn';

const TONES: Record<Tone, string> = {
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-surface-2 text-ink-2',
  brand: 'bg-brand-soft text-brand-ink',
};

const DOTS: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  neutral: 'bg-muted',
  brand: 'bg-brand',
};

export function Badge({ tone = 'neutral', children, className, dot = true }: { tone?: Tone; children: React.ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={cn('inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11.5px] font-semibold tracking-[0.02em]', TONES[tone], className)}>
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} aria-hidden />}
      {children}
    </span>
  );
}

/** Looks a status up in one of the maps from constants/status. */
export function StatusBadge({ status, map, className }: { status: string; map: Record<string, { label: string; tone: Tone }>; className?: string }) {
  const meta = map[status] ?? { label: status.replace(/_/g, ' ').toLowerCase(), tone: 'neutral' as Tone };
  return (
    <Badge tone={meta.tone} className={className}>
      {meta.label}
    </Badge>
  );
}
