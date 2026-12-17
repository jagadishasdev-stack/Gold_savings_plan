import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, ChevronDown, Heart, LayoutGrid, ShoppingBag } from 'lucide-react';
import { Link, NavLink, useLocation, useOutlet } from 'react-router-dom';
import { Logo } from '@/components/common/brand';
import { buttonVariants } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { Dialog, SheetContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useAppConfig } from '@/features/app-config/api';
import { navIcon } from '@/features/app-config/icons';
import { useUnreadCount } from '@/features/notifications/api';
import { useCart } from '@/features/shop/api';
import { useSession } from '@/store/session.store';
import type { NavItem } from '@/types/api';
import { cn } from '@/utils/cn';

/** Used until the store's configuration arrives (and if it cannot be loaded). */
const FALLBACK_NAV: NavItem[] = [
  { key: 'HOME', clientKey: 'home', label: 'Home', icon: 'home', route: '/', placement: 'BOTTOM', order: 0 },
  { key: 'SCHEMES', clientKey: 'schemes', label: 'Schemes', icon: 'gem', route: '/schemes', placement: 'BOTTOM', order: 1 },
  { key: 'SAVINGS', clientKey: 'savings', label: 'My Savings', icon: 'wallet', route: '/savings', placement: 'BOTTOM', order: 2 },
  { key: 'PROFILE', clientKey: 'profile', label: 'Profile', icon: 'user', route: '/profile', placement: 'BOTTOM', order: 9 },
];

/**
 * Customer shell. Navigation is built from the admin-controlled app config
 * (GET /app-config): disabled features never appear, "BOTTOM" items form the
 * mobile tab bar and "MENU" items live under "More".
 */
export function CustomerLayout() {
  const location = useLocation();
  const profile = useSession((s) => s.customer.profile);
  const config = useAppConfig();
  const { data: unread } = useUnreadCount();
  const { data: cart } = useCart();
  const [moreOpen, setMoreOpen] = useState(false);

  const nav = [...(config.data?.navigation ?? FALLBACK_NAV)].sort((a, b) => a.order - b.order);
  const bottom = nav.filter((n) => n.placement === 'BOTTOM').slice(0, 5);
  const menu = nav.filter((n) => n.placement === 'MENU');
  const features = config.data?.features;
  const shopOn = features?.shop === true;
  const notificationsOn = features ? features.notifications !== false : true;
  const desktop = bottom.filter((n) => n.key !== 'PROFILE');

  return (
    <div className="min-h-dvh">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:shadow-lift">
        Skip to content
      </a>

      <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6 lg:h-[72px]">
          <Logo />
          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {desktop.map((n) => (
              <NavLink
                key={n.key}
                to={n.route}
                end={n.route === '/'}
                className={({ isActive }) => cn('relative rounded-full px-4 py-2 text-sm font-semibold transition-colors', isActive ? 'text-ink' : 'text-muted hover:text-ink')}
              >
                {({ isActive }) => (
                  <>
                    {n.label}
                    {isActive && <motion.span layoutId="top-nav" className="absolute inset-x-4 -bottom-[17px] h-[2px] bg-brand" transition={{ type: 'spring', stiffness: 400, damping: 36 }} />}
                  </>
                )}
              </NavLink>
            ))}
            {menu.length > 0 && (
              <DropdownMenu>
                <DropdownMenuTrigger className="flex items-center gap-1 rounded-full px-4 py-2 text-sm font-semibold text-muted transition-colors hover:text-ink">
                  More <ChevronDown className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {menu.map((n) => {
                    const Icon = navIcon(n.icon);
                    return (
                      <DropdownMenuItem key={n.key} asChild>
                        <Link to={n.route}>
                          <Icon /> {n.label}
                        </Link>
                      </DropdownMenuItem>
                    );
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </nav>
          <div className="flex items-center gap-1">
            {menu.length > 0 && (
              <button type="button" onClick={() => setMoreOpen(true)} className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'lg:hidden')} aria-label="More">
                <LayoutGrid className="!size-5" strokeWidth={1.6} />
              </button>
            )}
            {shopOn && (
              <>
                <Link to="/wishlist" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'hidden sm:inline-flex')} aria-label="Wishlist">
                  <Heart className="!size-5" strokeWidth={1.6} />
                </Link>
                <Link to="/cart" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }))} aria-label={cart?.itemCount ? `Cart (${cart.itemCount} items)` : 'Cart'}>
                  <ShoppingBag className="!size-5" strokeWidth={1.6} />
                  {!!cart?.itemCount && <Badge value={cart.itemCount} tone="brand" />}
                </Link>
              </>
            )}
            {notificationsOn && (
              <Link to="/notifications" className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }))} aria-label={unread ? `Notifications (${unread} unread)` : 'Notifications'}>
                <Bell className="!size-5" strokeWidth={1.6} />
                {!!unread && <Badge value={unread} />}
              </Link>
            )}
            <Link to="/profile" className="ml-1 hidden rounded-full lg:block" aria-label="Profile">
              <Avatar src={profile?.photoUrl} name={profile?.fullName} className="size-9" />
            </Link>
          </div>
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          id="main"
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto max-w-6xl px-4 pb-32 pt-6 sm:px-6 sm:pt-8 lg:pb-20"
        >
          <FrozenOutlet />
        </motion.main>
      </AnimatePresence>

      <nav aria-label="Primary" className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-xl safe-bottom lg:hidden">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${Math.max(bottom.length, 1)}, minmax(0, 1fr))` }}>
          {bottom.map((n) => {
            const Icon = navIcon(n.icon);
            return (
              <li key={n.key}>
                <NavLink to={n.route} end={n.route === '/'} className="relative flex h-16 flex-col items-center justify-center gap-1 text-[10.5px] font-semibold tracking-[0.02em]">
                  {({ isActive }) => (
                    <>
                      {isActive && <motion.span layoutId="bottom-nav" className="absolute top-0 h-[2px] w-8 rounded-full bg-brand" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                      <Icon className={cn('size-[22px] transition-colors', isActive ? 'text-brand-ink' : 'text-muted')} strokeWidth={isActive ? 1.9 : 1.5} />
                      <span className={isActive ? 'text-ink' : 'text-muted'}>{n.label}</span>
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
        </ul>
      </nav>

      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent>
          <div className="p-6">
            <p className="eyebrow">Menu</p>
            <h2 className="mt-1 font-display text-2xl font-semibold text-ink">More</h2>
            <ul className="mt-5 grid grid-cols-3 gap-3">
              {[...menu, ...(shopOn ? [{ key: 'WISHLIST', label: 'Wishlist', route: '/wishlist', icon: null }] : [])].map((n) => {
                const Icon = n.key === 'WISHLIST' ? Heart : navIcon(n.icon);
                return (
                  <li key={n.key}>
                    <Link to={n.route} onClick={() => setMoreOpen(false)} className="flex flex-col items-center gap-2 rounded-xl border border-line bg-surface p-4 text-center text-[12.5px] font-semibold text-ink-2 hover:border-brand">
                      <Icon className="size-6 text-brand-ink" strokeWidth={1.5} />
                      {n.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </SheetContent>
      </Dialog>
    </div>
  );
}

function Badge({ value, tone = 'danger' }: { value: number; tone?: 'danger' | 'brand' }) {
  return (
    <span
      className={cn('absolute right-1.5 top-1.5 flex min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-4', tone === 'danger' ? 'bg-danger text-white' : 'bg-brand text-on-brand')}
      aria-hidden
    >
      {value > 9 ? '9+' : value}
    </span>
  );
}

/**
 * The page a transition wrapper was mounted with. A plain <Outlet /> inside the exiting
 * wrapper would render the next route during the exit animation, and that instance (with
 * anything the user did in it) is discarded when the next wrapper mounts.
 */
function FrozenOutlet() {
  const outlet = useOutlet();
  const [page] = useState(outlet);
  return page;
}
