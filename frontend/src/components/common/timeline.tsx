import { Check } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/utils/cn';

export interface TimelineItem {
  id: string;
  state: 'done' | 'current' | 'overdue' | 'upcoming' | 'muted';
  title: React.ReactNode;
  meta?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}

/** Vertical timeline with a continuous rail; completed nodes are filled gold. */
export function Timeline({ items, className }: { items: TimelineItem[]; className?: string }) {
  return (
    <ol className={cn('relative', className)}>
      {items.map((item, i) => (
        <motion.li
          key={item.id}
          initial={{ opacity: 0, x: -6 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: Math.min(i * 0.035, 0.5), duration: 0.35 }}
          className="relative flex gap-4 pb-1"
        >
          <div className="relative flex flex-col items-center">
            <span
              className={cn(
                'relative z-10 mt-4 flex size-7 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold',
                item.state === 'done' && 'border-brand bg-brand text-on-brand',
                item.state === 'current' && 'border-brand bg-surface text-brand-ink ring-4 ring-brand/15',
                item.state === 'overdue' && 'border-danger bg-danger-soft text-danger',
                item.state === 'upcoming' && 'border-line-strong bg-surface text-muted',
                item.state === 'muted' && 'border-line bg-surface-2 text-muted',
              )}
              aria-hidden
            >
              {item.state === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : <span className="size-1.5 rounded-full bg-current" />}
            </span>
            {i < items.length - 1 && <span className={cn('absolute top-11 bottom-[-16px] w-px', item.state === 'done' ? 'bg-brand/60' : 'bg-line')} aria-hidden />}
          </div>
          <div className="min-w-0 flex-1 py-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-semibold text-ink">{item.title}</div>
                {item.meta && <div className="mt-0.5 text-[13px] text-muted">{item.meta}</div>}
              </div>
              {item.aside && <div className="shrink-0 text-right">{item.aside}</div>}
            </div>
            {item.children}
          </div>
        </motion.li>
      ))}
    </ol>
  );
}
