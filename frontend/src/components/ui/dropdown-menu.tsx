import * as React from 'react';
import * as DropdownPrimitive from '@radix-ui/react-dropdown-menu';
import { cn } from '@/utils/cn';

export const DropdownMenu = DropdownPrimitive.Root;
export const DropdownMenuTrigger = DropdownPrimitive.Trigger;

export const DropdownMenuContent = React.forwardRef<HTMLDivElement, DropdownPrimitive.DropdownMenuContentProps>(({ className, sideOffset = 8, ...props }, ref) => (
  <DropdownPrimitive.Portal>
    <DropdownPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      className={cn('z-50 min-w-[200px] overflow-hidden rounded-lg border border-line bg-surface p-1.5 shadow-lift data-[state=open]:animate-[fade-in_150ms_ease-out]', className)}
      {...props}
    />
  </DropdownPrimitive.Portal>
));
DropdownMenuContent.displayName = 'DropdownMenuContent';

export const DropdownMenuItem = React.forwardRef<HTMLDivElement, DropdownPrimitive.DropdownMenuItemProps & { destructive?: boolean }>(
  ({ className, destructive, ...props }, ref) => (
    <DropdownPrimitive.Item
      ref={ref}
      className={cn(
        'flex cursor-pointer select-none items-center gap-2.5 rounded-md px-3 py-2.5 text-sm outline-none transition-colors data-[highlighted]:bg-surface-2 data-[disabled]:pointer-events-none data-[disabled]:opacity-50 [&_svg]:size-4 [&_svg]:text-muted',
        destructive ? 'text-danger [&_svg]:text-danger' : 'text-ink',
        className,
      )}
      {...props}
    />
  ),
);
DropdownMenuItem.displayName = 'DropdownMenuItem';

export const DropdownMenuLabel = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => <div className={cn('px-3 pb-2 pt-1.5', className)} {...props} />;
export const DropdownMenuSeparator = () => <DropdownPrimitive.Separator className="-mx-1.5 my-1.5 h-px bg-line" />;
