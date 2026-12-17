import { useEffect, useState } from 'react';
import {
  Activity, ArrowLeftRight, BarChart3, BellRing, BookCheck, Boxes, Building2, CalendarDays, ChevronDown, ClipboardList, CreditCard, Download, FileClock, FileText,
  Gem, Gift, Headset, History, Home, Images, KeyRound, LayoutDashboard, LayoutList, LogOut, Menu, Navigation, Package, PanelsTopLeft, Scale, Settings, ShieldCheck,
  ShoppingBag, SlidersHorizontal, Sparkles, Tags, ToggleRight, TrendingUp, UserCog, Users, WalletCards,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { logout } from '@/api/client';
import { useAdminGet } from '@/features/admin/api';
import { Logo } from '@/components/common/brand';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/controls';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, SheetContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { AlertsBell } from '@/features/admin/components/alerts-bell';
import { ChangePasswordDialog } from '@/features/admin/components/change-password-dialog';
import { GlobalSearch } from '@/features/admin/components/global-search';
import { useIdleLogout } from '@/features/admin/hooks/use-idle-logout';
import { useBranding } from '@/hooks/use-branding';
import { useCan } from '@/routes/guards';
import { useSession } from '@/store/session.store';
import { cn } from '@/utils/cn';

type Item = { to: string; label: string; icon: typeof Gem; perm?: string | string[]; end?: boolean };
type Group = { key: string; title: string; items: Item[] };

/** The console's information architecture (Admin sidebar). Items are shown only with the permission to use them. */
export const ADMIN_NAV: Group[] = [
  { key: 'overview', title: '', items: [{ to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perm: 'dashboard.view', end: true }] },
  {
    key: 'customers',
    title: 'Customers',
    items: [
      { to: '/admin/customers', label: 'All Customers', icon: Users, perm: 'customers.read' },
      { to: '/admin/customer-activity', label: 'Customer Activity', icon: Activity, perm: 'audit_logs.read' },
      { to: '/admin/support', label: 'Support Requests', icon: Headset, perm: 'support.manage' },
    ],
  },
  {
    key: 'savings',
    title: 'Savings',
    items: [
      { to: '/admin/schemes', label: 'Schemes', icon: Gem, perm: 'schemes.read' },
      { to: '/admin/enrollments', label: 'Enrollments', icon: BookCheck, perm: 'enrollments.read' },
      { to: '/admin/installments', label: 'Installments', icon: WalletCards, perm: 'installments.read' },
      { to: '/admin/redemptions', label: 'Redemptions', icon: ShoppingBag, perm: 'redemptions.read' },
    ],
  },
  { key: 'family', title: 'Family Gold', items: [
    { to: '/admin/family', label: 'Family groups', icon: Users, perm: 'family.read', end: true },
    { to: '/admin/family/contributions', label: 'Family contributions', icon: WalletCards, perm: ['family.read', 'payments.read'] },
    { to: '/admin/family/rewards', label: 'Family rewards', icon: Gift, perm: 'family.read' },
    { to: '/admin/family/redemptions', label: 'Family redemptions', icon: ShoppingBag, perm: 'family.read' },
    { to: '/admin/family/plans', label: 'Family plans', icon: Gem, perm: 'family.read' },
    { to: '/admin/family/gifts', label: 'Gift inventory', icon: Package, perm: 'family.read' },
    { to: '/admin/family/rules', label: 'Reward rules', icon: Sparkles, perm: 'family.read' },
    { to: '/admin/family/reports', label: 'Family reports', icon: BarChart3, perm: ['family.read', 'reports.read'] },
    { to: '/admin/family/reconciliation', label: 'Reconciliation', icon: Scale, perm: ['family.read', 'ledger.read'] },
  ] },
  {
    key: 'finance',
    title: 'Finance',
    items: [
      { to: '/admin/payments', label: 'Payments', icon: CreditCard, perm: 'payments.read' },
      { to: '/admin/transactions', label: 'Transactions', icon: ArrowLeftRight, perm: 'transactions.read' },
      { to: '/admin/adjustments', label: 'Ledger & Adjustments', icon: Scale, perm: 'ledger.read' },
      { to: '/admin/reconciliation', label: 'Financial reconciliation', icon: ShieldCheck, perm: ['ledger.read', 'payments.read'] },
    ],
  },
  {
    key: 'ecommerce',
    title: 'Ecommerce',
    items: [
      { to: '/admin/products', label: 'Products', icon: Package, perm: 'products.read' },
      { to: '/admin/categories', label: 'Categories & Collections', icon: Tags, perm: 'products.read' },
      { to: '/admin/orders', label: 'Orders', icon: ClipboardList, perm: 'orders.read' },
      { to: '/admin/inventory', label: 'Inventory', icon: Boxes, perm: 'products.read' },
      { to: '/admin/offers', label: 'Offers', icon: Sparkles, perm: 'offers.read' },
      { to: '/admin/coupons', label: 'Coupons', icon: Tags, perm: 'offers.read' },
    ],
  },
  {
    key: 'marketing',
    title: 'Marketing',
    items: [
      { to: '/admin/banners', label: 'Banners', icon: Images, perm: 'banners.manage' },
      { to: '/admin/notifications', label: 'Notifications', icon: BellRing, perm: 'notifications.read' },
    ],
  },
  {
    key: 'reports',
    title: 'Reports',
    items: [
      { to: '/admin/reports/daily', label: 'Daily Report', icon: CalendarDays, perm: 'reports.read' },
      { to: '/admin/reports/periodic', label: 'Weekly · Monthly · Yearly', icon: BarChart3, perm: 'reports.read' },
      { to: '/admin/reports', label: 'Report Center', icon: LayoutList, perm: 'reports.read', end: true },
      { to: '/admin/reports/exports', label: 'Downloads', icon: Download, perm: 'reports.export' },
    ],
  },
  {
    key: 'app',
    title: 'App Control',
    items: [
      { to: '/admin/app-control/features', label: 'Customer App Features', icon: ToggleRight, perm: 'app_features.read' },
      { to: '/admin/app-control/navigation', label: 'Navigation', icon: Navigation, perm: 'app_features.read' },
      { to: '/admin/app-control/homepage', label: 'Homepage Sections', icon: PanelsTopLeft, perm: 'app_features.read' },
      { to: '/admin/app-control/configuration', label: 'App Configuration', icon: SlidersHorizontal, perm: 'settings.read' },
      { to: '/admin/app-control/content', label: 'Content & Policies', icon: FileText, perm: 'settings.read' },
      { to: '/admin/app-control/sidebar', label: 'Admin Sidebar', icon: LayoutList, perm: 'settings.manage' },
    ],
  },
  {
    key: 'gold',
    title: 'Gold',
    items: [
      { to: '/admin/gold-rates', label: 'Gold Rates', icon: TrendingUp, end: true },
      { to: '/admin/gold-rates/history', label: 'Rate History', icon: History },
    ],
  },
  {
    key: 'system',
    title: 'System',
    items: [
      { to: '/admin/branches', label: 'Branches', icon: Building2, perm: 'branches.read' },
      { to: '/admin/users', label: 'Admins & Staff', icon: UserCog, perm: 'users.read' },
      { to: '/admin/roles', label: 'Roles & Permissions', icon: ShieldCheck, perm: 'roles.read' },
      { to: '/admin/audit-logs', label: 'Admin Activity', icon: FileClock, perm: 'audit_logs.read' },
      { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.read' },
    ],
  },
];

export interface AdminNavigationLayout { groupOrder: string[]; hiddenItems: string[] }

/** Applies the store's sidebar layout: saved group order first (unknown groups keep their default place after), hidden items removed. */
export function applyNavLayout(layout: AdminNavigationLayout | undefined): Group[] {
  if (!layout) return ADMIN_NAV;
  const rank = (key: string) => {
    const i = layout.groupOrder.indexOf(key);
    return i === -1 ? layout.groupOrder.length + ADMIN_NAV.findIndex((g) => g.key === key) : i;
  };
  const hidden = new Set(layout.hiddenItems);
  return [...ADMIN_NAV].sort((a, b) => rank(a.key) - rank(b.key)).map((g) => ({ ...g, items: g.items.filter((i) => !hidden.has(i.to)) }));
}

const COLLAPSE_KEY = 'gs.console.collapsed';
const readCollapsed = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(COLLAPSE_KEY) ?? '[]');
  } catch {
    return [];
  }
};

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const can = useCan();
  const layout = useAdminGet<AdminNavigationLayout>('admin-navigation', '/admin/navigation');
  const nav = applyNavLayout(layout.data);
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState<string[]>(readCollapsed);
  const toggle = (key: string) =>
    setCollapsed((c) => {
      const next = c.includes(key) ? c.filter((k) => k !== key) : [...c, key];
      try {
        localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next));
      } catch {
        /* per-browser convenience only */
      }
      return next;
    });

  return (
    <nav aria-label="Admin" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {nav.map((g) => {
        const items = g.items.filter((i) => !i.perm || can(...(Array.isArray(i.perm) ? i.perm : [i.perm])));
        if (!items.length) return null;
        const hasActive = items.some((i) => (i.end ? pathname === i.to : pathname.startsWith(i.to)));
        const open = !g.title || hasActive || !collapsed.includes(g.key);
        return (
          <div key={g.key} className={g.title ? 'pt-2' : undefined}>
            {g.title && (
              <button
                type="button"
                onClick={() => toggle(g.key)}
                aria-expanded={open}
                className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-on-night/40 transition-colors hover:text-on-night/70"
              >
                {g.title}
                <ChevronDown className={cn('size-3.5 transition-transform', !open && '-rotate-90')} />
              </button>
            )}
            {open && (
              <ul className="space-y-0.5">
                {items.map((i) => (
                  <li key={i.to}>
                    <NavLink
                      to={i.to}
                      end={i.end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'group flex items-center gap-3 rounded-md px-3 py-[7px] text-[13.5px] font-medium transition-colors',
                          isActive ? 'bg-white/[0.07] text-on-night' : 'text-on-night/60 hover:bg-white/[0.04] hover:text-on-night',
                        )
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <i.icon className={cn('size-[17px]', isActive ? 'text-brand-on-night' : 'text-on-night/45 group-hover:text-on-night/70')} strokeWidth={1.7} />
                          {i.label}
                          {isActive && <span className="ml-auto size-1.5 rounded-full bg-brand-on-night" />}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

function SidebarShell({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col bg-night">
      <div className="border-b border-white/[0.06] px-5 py-5">
        <Logo inverted to="/admin" />
      </div>
      <SidebarNav onNavigate={onNavigate} />
      <div className="border-t border-white/[0.06] px-5 py-4 text-[11px] text-on-night/40">Control centre · v2.0</div>
    </div>
  );
}

export function AdminLayout() {
  const [open, setOpen] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const profile = useSession((s) => s.staff.profile);
  const { storeName, branches } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const branch = branches.find((b) => b.id === profile?.branchId);

  useEffect(() => setOpen(false), [location.pathname]);

  const signOut = async (reason?: 'idle') => {
    await logout('staff');
    qc.removeQueries({ queryKey: ['admin'] });
    navigate(`/admin/login${reason ? '?reason=idle' : ''}`, { replace: true });
  };
  const idle = useIdleLogout(profile?.idleTimeoutMinutes ?? 30, () => void signOut('idle'));

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[264px_1fr] print:block">
      <aside className="no-print sticky top-0 hidden h-dvh lg:block">
        <SidebarShell />
      </aside>
      <Dialog open={open} onOpenChange={setOpen}>
        <SheetContent className="!left-0 !right-auto !top-0 !h-dvh !max-h-none !w-[280px] !rounded-none !border-0 !p-0 sm:!rounded-r-2xl" width="">
          <SidebarShell onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Dialog>

      <div className="min-w-0">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-line bg-bg/85 px-4 backdrop-blur-xl sm:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <button type="button" className="rounded-md p-2 text-ink lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation">
              <Menu className="size-5" />
            </button>
            <div className="hidden shrink-0 xl:block">
              <p className="text-[13px] font-semibold text-ink">{storeName}</p>
              <p className="text-xs text-muted">{branch ? `${branch.name} branch` : 'All branches'}</p>
            </div>
            <div className="min-w-0 flex-1 xl:ml-6">
              <GlobalSearch />
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <AlertsBell />
            <DropdownMenu>
              <DropdownMenuTrigger className="flex items-center gap-3 rounded-full py-1 pl-1 pr-3 transition-colors hover:bg-surface-2" aria-label="Account menu">
                <Avatar name={profile?.name} className="size-9" />
                <span className="hidden text-left md:block">
                  <span className="block text-[13px] font-semibold text-ink">{profile?.name}</span>
                  <span className="block text-[11px] text-muted">{profile?.roles.map((r) => r.replace(/_/g, ' ').toLowerCase()).join(', ')}</span>
                </span>
                <ChevronDown className="size-4 text-muted" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  <p className="text-sm font-semibold text-ink">{profile?.name}</p>
                  <p className="text-xs text-muted">{profile?.email ?? profile?.mobile}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => window.open('/', '_blank', 'noopener')}>
                  <Home /> Open customer app
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setChangingPassword(true)}>
                  <KeyRound /> {profile?.hasPassword ? 'Change password' : 'Set a password'}
                </DropdownMenuItem>
                <DropdownMenuItem destructive onSelect={() => void signOut()}>
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-[1400px] px-4 py-6 sm:px-8 sm:py-8">
          <Outlet />
        </main>
      </div>

      <ChangePasswordDialog open={changingPassword} onOpenChange={setChangingPassword} hasPassword={!!profile?.hasPassword} />
      <Dialog open={idle.warning} onOpenChange={(o) => !o && idle.stayActive()}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Still there?</DialogTitle>
            <DialogDescription>For security you will be signed out in less than a minute because of inactivity.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => void signOut()}>Sign out</Button>
            <Button onClick={idle.stayActive}>Stay signed in</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
