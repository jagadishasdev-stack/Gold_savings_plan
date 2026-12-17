import {
  Bell, Gem, Gift, Headset, Home, LayoutGrid, Package, ReceiptText, ShoppingBag, Sparkles, TrendingUp, UserRound, WalletMinimal, type LucideIcon,
} from 'lucide-react';

/** Icon names stored on app features (admin-editable) → icons. Unknown names fall back to a grid. */
const ICONS: Record<string, LucideIcon> = {
  home: Home,
  gem: Gem,
  wallet: WalletMinimal,
  'shopping-bag': ShoppingBag,
  receipt: ReceiptText,
  'trending-up': TrendingUp,
  package: Package,
  sparkles: Sparkles,
  bell: Bell,
  gift: Gift,
  headset: Headset,
  user: UserRound,
};

export const navIcon = (name: string | null | undefined): LucideIcon => (name && ICONS[name]) || LayoutGrid;
export const NAV_ICON_NAMES = Object.keys(ICONS);
