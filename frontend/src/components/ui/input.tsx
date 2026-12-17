import * as React from 'react';
import { cn } from '@/utils/cn';

export const inputClass =
  'flex h-12 w-full rounded-md border border-line-strong bg-surface px-4 text-[15px] text-ink shadow-[inset_0_1px_0_rgb(0_0_0/0.02)] transition-colors placeholder:text-muted/70 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand/15 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-muted aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/10';

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(inputClass, className)} {...props} />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(inputClass, 'min-h-[96px] py-3 leading-relaxed', className)} {...props} />
));
Textarea.displayName = 'Textarea';

/** Input with a fixed leading element (e.g. +91, ₹). */
export const AffixInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { prefix: React.ReactNode }>(
  ({ className, prefix, ...props }, ref) => (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center border-r border-line pl-4 pr-3 text-[15px] font-medium text-muted">{prefix}</span>
      <input ref={ref} className={cn(inputClass, 'pl-[4.25rem] tabular', className)} {...props} />
    </div>
  ),
);
AffixInput.displayName = 'AffixInput';
