import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/utils/cn';

const buttonVariants = cva(
  'relative inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-semibold tracking-[0.01em] transition-[background,color,box-shadow,transform,border-color] duration-200 ease-luxe active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-[1.05em] [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-night text-on-night shadow-soft hover:bg-night-2 dark:bg-brand dark:text-on-brand dark:hover:brightness-110',
        gold: 'bg-brand text-on-brand shadow-soft hover:brightness-[1.06]',
        outline: 'border border-line-strong bg-surface text-ink hover:border-brand hover:bg-brand-soft/40',
        ghost: 'text-ink hover:bg-surface-2',
        subtle: 'bg-surface-2 text-ink hover:bg-surface-3',
        link: 'h-auto px-0 text-brand-ink underline-offset-4 hover:underline',
        danger: 'bg-danger text-white shadow-soft hover:brightness-110',
        'danger-outline': 'border border-danger/40 bg-surface text-danger hover:bg-danger-soft',
      },
      size: {
        sm: 'h-9 rounded-md px-3.5 text-[13px]',
        md: 'h-11 rounded-md px-5 text-sm',
        lg: 'h-12 rounded-lg px-6 text-[15px]',
        xl: 'h-14 rounded-lg px-7 text-base',
        icon: 'size-10 rounded-full',
        'icon-sm': 'size-8 rounded-full',
      },
      block: { true: 'w-full' },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, block, asChild, loading, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size, block }), className)}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            {children}
          </>
        )}
      </Comp>
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
