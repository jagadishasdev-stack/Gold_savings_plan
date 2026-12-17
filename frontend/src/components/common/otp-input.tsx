import * as React from 'react';
import { cn } from '@/utils/cn';

/**
 * Six-box OTP entry with paste support, arrow-key navigation and the
 * `one-time-code` autofill hint for SMS auto-fill on mobile.
 */
export function OTPInput({
  value,
  onChange,
  length = 6,
  disabled,
  invalid,
  autoFocus,
  onComplete,
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  disabled?: boolean;
  invalid?: boolean;
  autoFocus?: boolean;
  onComplete?: (v: string) => void;
}) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  const set = (next: string) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    onChange(clean);
    if (clean.length === length) onComplete?.(clean);
  };

  const onKey = (i: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) {
      refs.current[i - 1]?.focus();
      set(value.slice(0, i - 1) + value.slice(i));
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus();
    else if (e.key === 'ArrowRight' && i < length - 1) refs.current[i + 1]?.focus();
  };

  const onInput = (i: number, raw: string) => {
    const d = raw.replace(/\D/g, '');
    if (!d) {
      set(value.slice(0, i) + value.slice(i + 1));
      return;
    }
    if (d.length > 1) {
      set(d);
      refs.current[Math.min(d.length, length) - 1]?.focus();
      return;
    }
    const arr = digits.slice();
    arr[i] = d;
    set(arr.join(''));
    if (i < length - 1) refs.current[i + 1]?.focus();
  };

  return (
    <div className="flex justify-between gap-2 sm:gap-3" role="group" aria-label="One-time password">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={d}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={i === 0 ? length : 1}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          aria-label={`Digit ${i + 1}`}
          aria-invalid={invalid || undefined}
          onChange={(e) => onInput(i, e.target.value)}
          onKeyDown={(e) => onKey(i, e)}
          onFocus={(e) => e.target.select()}
          onPaste={(e) => {
            e.preventDefault();
            set(e.clipboardData.getData('text'));
          }}
          className={cn(
            'h-14 w-full min-w-0 max-w-14 rounded-md border bg-surface text-center font-display text-[28px] font-semibold text-ink transition-all tabular focus:outline-none focus:ring-4 disabled:opacity-60',
            invalid ? 'border-danger focus:ring-danger/10' : d ? 'border-brand focus:ring-brand/15' : 'border-line-strong focus:border-brand focus:ring-brand/15',
          )}
        />
      ))}
    </div>
  );
}
