import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Button, type ButtonProps } from '@/components/ui/button';

/** Icon-only button with a required accessible label. */
export const IconButton = React.forwardRef<HTMLButtonElement, Omit<ButtonProps, 'children'> & { icon: LucideIcon; label: string; badge?: number }>(
  ({ icon: Icon, label, badge, variant = 'ghost', size = 'icon', ...props }, ref) => (
    <Button ref={ref} variant={variant} size={size} aria-label={badge ? `${label} (${badge} unread)` : label} title={label} {...props}>
      <Icon className="!size-5" strokeWidth={1.6} />
      {!!badge && (
        <span className="absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white" aria-hidden>
          {badge > 9 ? '9+' : badge}
        </span>
      )}
    </Button>
  ),
);
IconButton.displayName = 'IconButton';
