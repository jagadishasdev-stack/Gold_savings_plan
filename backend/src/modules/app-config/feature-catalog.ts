import type { FeatureVisibility } from '@prisma/client';

export type NavPlacement = 'BOTTOM' | 'MENU' | 'NONE';

export interface FeatureDefinition {
  key: string;
  /** Key used in the customer app's config map (GET /app-config/features) */
  clientKey: string;
  name: string;
  description: string;
  icon: string;
  route: string;
  navPlacement: NavPlacement;
  isCore?: boolean;
  visibility?: FeatureVisibility;
}

/**
 * Customer app features the admin can control. New tenants get these rows; the
 * order here is the default display order.
 */
export const FEATURE_CATALOG: FeatureDefinition[] = [
  { key: 'HOME', clientKey: 'home', name: 'Home', description: 'Home screen with savings summary and promotions', icon: 'home', route: '/', navPlacement: 'BOTTOM', isCore: true },
  { key: 'SCHEMES', clientKey: 'schemes', name: 'Schemes', description: 'Browse and join gold savings schemes', icon: 'gem', route: '/schemes', navPlacement: 'BOTTOM' },
  { key: 'SAVINGS', clientKey: 'savings', name: 'My Savings', description: 'Enrolled plans, installments and the digital ledger', icon: 'wallet', route: '/savings', navPlacement: 'BOTTOM' },
  { key: 'FAMILY_SAVINGS', clientKey: 'familySavings', name: 'Family Gold', description: 'Shared family savings and member contributions', icon: 'users', route: '/family', navPlacement: 'MENU' },
  { key: 'REWARDS', clientKey: 'rewards', name: 'Rewards', description: 'Family gifts and benefits', icon: 'gift', route: '/family/rewards', navPlacement: 'MENU' },
  { key: 'SHOP', clientKey: 'shop', name: 'Shop', description: 'Jewellery catalogue, wishlist, cart and checkout', icon: 'shopping-bag', route: '/shop', navPlacement: 'BOTTOM' },
  { key: 'TRANSACTIONS', clientKey: 'transactions', name: 'Transactions', description: 'Payment history and receipts', icon: 'receipt', route: '/transactions', navPlacement: 'MENU' },
  { key: 'GOLD_RATES', clientKey: 'goldRates', name: 'Gold Rates', description: "Today's rates and rate history", icon: 'trending-up', route: '/gold-rates', navPlacement: 'MENU' },
  { key: 'ORDERS', clientKey: 'orders', name: 'Orders', description: 'Order history and order tracking', icon: 'package', route: '/orders', navPlacement: 'MENU' },
  { key: 'OFFERS', clientKey: 'offers', name: 'Offers', description: 'Promotions and member events', icon: 'sparkles', route: '/offers', navPlacement: 'MENU' },
  { key: 'NOTIFICATIONS', clientKey: 'notifications', name: 'Notifications', description: 'In-app notifications and reminders', icon: 'bell', route: '/notifications', navPlacement: 'NONE' },
  { key: 'REDEMPTION', clientKey: 'redemption', name: 'Redemption', description: 'Request redemption of matured savings', icon: 'gift', route: '/savings', navPlacement: 'NONE' },
  { key: 'CONTACT_US', clientKey: 'contactUs', name: 'Contact Us', description: 'Contact details and support requests', icon: 'headset', route: '/profile/contact', navPlacement: 'MENU' },
  { key: 'PROFILE', clientKey: 'profile', name: 'Profile', description: 'Profile, preferences and policies', icon: 'user', route: '/profile', navPlacement: 'BOTTOM', isCore: true },
];

export const FEATURE_KEYS = FEATURE_CATALOG.map((f) => f.key);
export type FeatureKey = (typeof FEATURE_CATALOG)[number]['key'];

export interface HomepageSectionDefinition {
  key: string;
  title: string;
  /** Feature the section depends on; hidden when that feature is disabled */
  feature?: string;
  enabled?: boolean;
}

export const HOMEPAGE_CATALOG: HomepageSectionDefinition[] = [
  { key: 'HERO_BANNER', title: 'Hero banner' },
  { key: 'SAVINGS_SUMMARY', title: 'Savings summary', feature: 'SAVINGS' },
  { key: 'FAMILY_SAVINGS', title: 'Family Gold', feature: 'FAMILY_SAVINGS' },
  { key: 'QUICK_ACTIONS', title: 'Quick actions' },
  { key: 'ACTIVE_SCHEME', title: 'Active scheme', feature: 'SAVINGS' },
  { key: 'GOLD_RATE', title: 'Gold rate', feature: 'GOLD_RATES' },
  { key: 'SHOP', title: 'Shop by category', feature: 'SHOP' },
  { key: 'FEATURED_PRODUCTS', title: 'Featured products', feature: 'SHOP' },
  { key: 'LATEST_PRODUCTS', title: 'New arrivals', feature: 'SHOP' },
  { key: 'OFFERS', title: 'Offers', feature: 'OFFERS' },
  { key: 'NOTIFICATIONS', title: 'Latest notifications', feature: 'NOTIFICATIONS', enabled: false },
  { key: 'BRANCH_INFO', title: 'Branch information' },
  { key: 'REWARDS', title: 'Family rewards', feature: 'REWARDS' },
  { key: 'TESTIMONIALS', title: 'Testimonials' },
];
export const HOMEPAGE_KEYS = HOMEPAGE_CATALOG.map((s) => s.key);
