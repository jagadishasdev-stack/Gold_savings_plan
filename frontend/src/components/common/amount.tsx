import { cn } from '@/utils/cn';
import { moneyParts, type Money } from '@/utils/format';

const SIZES = {
  xs: 'text-base',
  sm: 'text-xl',
  md: 'text-[28px]',
  lg: 'text-[40px]',
  xl: 'text-[52px] sm:text-[60px]',
};

/**
 * Typographic money display: serif lining numerals with a lighter rupee symbol.
 * Accepts the API's decimal strings and formats them for display only.
 */
export function AmountDisplay({ value, size = 'md', className, muted }: { value: Money; size?: keyof typeof SIZES; className?: string; muted?: boolean }) {
  const p = moneyParts(value);
  return (
    <span className={cn('inline-flex items-baseline font-display font-semibold leading-none tabular', SIZES[size], muted && 'text-muted', className)} aria-label={`${p.sign}${p.symbol}${p.whole}${p.fraction}`}>
      {p.sign}
      <span className="mr-[0.08em] text-[0.62em] font-medium opacity-70" aria-hidden>
        {p.symbol}
      </span>
      <span aria-hidden>{p.whole}</span>
      {p.fraction && (
        <span className="text-[0.6em] opacity-70" aria-hidden>
          {p.fraction}
        </span>
      )}
    </span>
  );
}

/** Compact inline sans-serif amount for tables and rows. */
export function Amount({ value, className, sign }: { value: Money; className?: string; sign?: '+' | '−' }) {
  const p = moneyParts(value);
  return (
    <span className={cn('whitespace-nowrap font-semibold tabular', className)}>
      {sign}
      {p.symbol}
      {p.whole}
      {p.fraction}
    </span>
  );
}
