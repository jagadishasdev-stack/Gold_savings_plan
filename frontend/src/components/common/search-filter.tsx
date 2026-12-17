import * as React from 'react';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useDebounce } from '@/hooks/use-utils';
import { cn } from '@/utils/cn';
import { formatNumber } from '@/utils/format';

/** Debounced search input; emits after the user pauses typing. */
export function SearchBar({ value, onChange, placeholder = 'Search', className, label }: { value?: string; onChange: (v: string) => void; placeholder?: string; className?: string; label?: string }) {
  const [text, setText] = React.useState(value ?? '');
  const debounced = useDebounce(text, 350);
  const first = React.useRef(true);
  React.useEffect(() => setText(value ?? ''), [value]);
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (debounced !== (value ?? '')) onChange(debounced);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        className="h-10 w-full rounded-full border border-line-strong bg-surface pl-10 pr-9 text-sm text-ink placeholder:text-muted/70 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" onClick={() => setText('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted hover:text-ink" aria-label="Clear search">
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** Horizontal, scrollable filter chips (single select). */
export function FilterChips<T extends string>({ options, value, onChange, className, label }: { options: { value: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; className?: string; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn('scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-9 shrink-0 rounded-full border px-4 text-[13px] font-semibold transition-colors',
              active ? 'border-night bg-night text-on-night dark:border-brand dark:bg-brand dark:text-on-brand' : 'border-line-strong bg-surface text-ink-2 hover:border-brand/60',
            )}
          >
            {o.label}
            {o.count !== undefined && <span className={cn('ml-1.5 tabular', active ? 'opacity-70' : 'text-muted')}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('mb-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center', className)}>{children}</div>;
}

export function Pagination({ page, totalPages, total, onChange, className }: { page: number; totalPages: number; total: number; onChange: (p: number) => void; className?: string }) {
  if (total === 0) return null;
  return (
    <nav aria-label="Pagination" className={cn('mt-5 flex items-center justify-between gap-4 text-sm', className)}>
      <p className="text-muted">
        Page <span className="font-semibold text-ink tabular">{page}</span> of <span className="tabular">{totalPages}</span>
        <span className="hidden sm:inline"> · {formatNumber(total)} records</span>
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => onChange(page - 1)} disabled={page <= 1} className="inline-flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition-colors hover:border-brand disabled:opacity-40" aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        <button type="button" onClick={() => onChange(page + 1)} disabled={page >= totalPages} className="inline-flex size-9 items-center justify-center rounded-full border border-line-strong bg-surface text-ink transition-colors hover:border-brand disabled:opacity-40" aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}

/** Native date input styled to match; best accessibility and mobile pickers. */
export const DatePicker = React.forwardRef<HTMLInputElement, Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> & { size?: 'sm' | 'md' }>(({ className, size = 'md', ...props }, ref) => (
  <input
    ref={ref}
    type="date"
    className={cn(
      'rounded-md border border-line-strong bg-surface px-3 text-ink focus-visible:border-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 [color-scheme:light] dark:[color-scheme:dark]',
      size === 'sm' ? 'h-9 text-[13px]' : 'h-12 text-[15px]',
      className,
    )}
    {...props}
  />
));
DatePicker.displayName = 'DatePicker';
