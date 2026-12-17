import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/utils/cn';

/** Thin, elegant ring. Animates from 0 on mount to communicate progress. */
export function ProgressRing({
  value,
  size = 132,
  stroke = 5,
  className,
  trackClassName = 'text-line',
  barClassName = 'text-brand',
  children,
  label,
}: {
  value: number;
  size?: number;
  stroke?: number;
  className?: string;
  trackClassName?: string;
  barClassName?: string;
  children?: React.ReactNode;
  label: string;
}) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('relative inline-flex items-center justify-center', className)} style={{ width: size, height: size }} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth={stroke} className={trackClassName} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          className={barClassName}
          strokeDasharray={c}
          initial={{ strokeDashoffset: reduce ? c * (1 - pct / 100) : c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export function ProgressBar({ value, className, barClassName = 'bg-brand', label }: { value: number; className?: string; barClassName?: string; label: string }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-line', className)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <motion.div className={cn('h-full rounded-full', barClassName)} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1], delay: 0.1 }} />
    </div>
  );
}

/** Segmented installment progress: one tick per installment. */
export function SegmentedProgress({ total, done, className, barClassName = 'bg-brand' }: { total: number; done: number; className?: string; barClassName?: string }) {
  return (
    <div className={cn('flex gap-1', className)} role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label={`${done} of ${total} installments paid`}>
      {Array.from({ length: total }, (_, i) => (
        <motion.span
          key={i}
          className={cn('h-1.5 flex-1 rounded-full', i < done ? barClassName : 'bg-current opacity-15')}
          initial={{ opacity: 0, scaleX: 0.4 }}
          animate={{ opacity: i < done ? 1 : 0.15, scaleX: 1 }}
          transition={{ delay: 0.05 * i, duration: 0.4 }}
        />
      ))}
    </div>
  );
}
