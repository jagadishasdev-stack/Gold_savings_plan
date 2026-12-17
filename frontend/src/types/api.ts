/** Shapes returned by the NestJS API. Money is always a decimal string. */
export type Money = string;
export type DateOnly = string; // YYYY-MM-DD
export type Timestamp = string; // ISO 8601

export interface ApiEnvelope<T> {
  success: true;
  data: T;
  message: string;
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ListQuery {
  page?: number;
  limit?: number;
  search?: string;
  order?: 'asc' | 'desc';
  [key: string]: string | number | boolean | undefined;
}

// ─── Branding ────────────────────────────────────────────────────────────
export interface Store {
  id: string;
  slug: string;
  name: string;
  legalName: string | null;
  tagline: string | null;
  logoUrl: string | null;
  /** Logo version for dark backgrounds (hero images, the admin sidebar). */
  logoLightUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  themeId: 'ivory' | 'noir' | 'rose';
  supportPhone: string | null;
  whatsappNumber: string | null;
  supportEmail: string | null;
  websiteUrl: string | null;
  socialLinks: Record<string, string>;
  address: string | null;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  phone: string | null;
  email: string | null;
  mapUrl: string | null;
  openingHours: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  _count?: { customers: number; enrollments: number; users: number };
}

export type DocumentKind = 'TERMS' | 'PRIVACY' | 'REFUND' | 'CANCELLATION' | 'ABOUT' | 'CONTACT' | 'SCHEME_TERMS' | 'FAMILY_TERMS' | 'FAQ' | 'SHIPPING' | 'OTHER';

export interface PublicConfig {
  store: Store;
  branches: Branch[];
  documents: { kind: DocumentKind; title: string }[];
  settings: { payment_methods?: string[]; features?: Record<string, boolean>; testimonials?: Testimonial[] };
  payments: { provider: 'sandbox' | 'razorpay'; keyId?: string };
}

export interface PolicyDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  content: string;
  version: number;
  publishedAt: Timestamp;
}

// ─── Auth ────────────────────────────────────────────────────────────────
export interface CustomerProfile {
  type: 'customer';
  id: string;
  fullName: string;
  mobile: string;
  email: string | null;
  pincode: string | null;
  customerCode: string;
  photoUrl: string | null;
}

export interface StaffProfile {
  type: 'staff';
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  tenantId: string | null;
  branchId: string | null;
  roles: string[];
  permissions: string[];
  hasPassword?: boolean;
  /** Minutes of inactivity before the console signs out */
  idleTimeoutMinutes?: number;
}

export interface SendOtpResult {
  expiresInSeconds: number;
  resendAfterSeconds: number;
  isRegistered: boolean;
  devOtp?: string;
}

export type VerifyOtpResult =
  | { status: 'AUTHENTICATED'; accessToken: string; profile: CustomerProfile | StaffProfile }
  | { status: 'REGISTRATION_REQUIRED'; registrationToken: string; mobile: string };

// ─── Schemes ─────────────────────────────────────────────────────────────
export type SchemeStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CLOSED' | 'ARCHIVED';
export type BenefitType = 'BONUS_INSTALLMENT' | 'PERCENT_OF_CONTRIBUTION' | 'FIXED_AMOUNT' | 'MAKING_CHARGE_DISCOUNT' | 'INFORMATIONAL' | 'GIFT';
export type Frequency = 'MONTHLY' | 'WEEKLY';

export interface SchemeBenefit {
  id?: string;
  type: BenefitType;
  title: string;
  description: string | null;
  value: string;
}

export interface SchemeTerm {
  id?: string;
  content: string;
  isImportant: boolean;
}

export interface SchemeFaq {
  id?: string;
  question: string;
  answer: string;
}

export interface ScheduleRow {
  sequence: number;
  dueDate: DateOnly;
  amount: Money;
}

export interface Scheme {
  contributionModel?: 'FIXED_INSTALLMENT' | 'FLEXIBLE_CONTRIBUTION' | 'ONE_TIME' | 'RECURRING' | 'FAMILY_SHARED';
  id: string;
  code: string;
  name: string;
  tagline: string | null;
  description: string;
  imageUrl: string | null;
  status: SchemeStatus;
  frequency: Frequency;
  installmentCount: number;
  installmentAmount: Money;
  minInstallmentAmount: Money;
  maxInstallmentAmount: Money;
  amountStep: Money;
  gracePeriodDays: number;
  maturityExtraDays: number;
  redemptionWindowDays: number;
  allowPrematureRedemption: boolean;
  minInstallmentsForPremature: number;
  eligibility: string | null;
  enrollmentStartDate: DateOnly | null;
  enrollmentEndDate: DateOnly | null;
  termsVersion: number;
  /** Empty = offered at every branch. */
  branchIds?: string[];
  accountingMode?: 'MONEY_SAVINGS' | 'GOLD_WEIGHT_ACCUMULATION';
  goldPurity?: 'K18' | 'K22' | 'K24' | null;
  visibleToCustomers?: boolean;
  isFeatured: boolean;
  sortOrder: number;
  benefits: SchemeBenefit[];
  terms?: SchemeTerm[];
  faqs?: SchemeFaq[];
  totalContribution: Money;
  projectedBenefit: Money;
  projectedMaturityValue: Money;
  availability: { open: boolean; reason?: string };
  startDate?: DateOnly;
  maturityDate?: DateOnly;
  schedule?: ScheduleRow[];
  _count?: { enrollments: number };
}

export interface SchemeQuote {
  installmentAmount: Money;
  totalContribution: Money;
  projectedBenefit: Money;
  projectedMaturityValue: Money;
  startDate: DateOnly;
  maturityDate: DateOnly;
  schedule: ScheduleRow[];
  installmentCount: number;
  frequency: Frequency;
}

// ─── Enrollments & installments ──────────────────────────────────────────
export type EnrollmentStatus = 'PENDING_PAYMENT' | 'ACTIVE' | 'COMPLETED' | 'MATURED' | 'REDEEMED' | 'CANCELLED';
export type InstallmentDisplayStatus = 'PAID' | 'DUE' | 'UPCOMING' | 'OVERDUE' | 'PROCESSING' | 'CANCELLED';

export interface InstallmentView {
  id: string;
  sequence: number;
  amount: Money;
  dueDate: DateOnly;
  status: 'PENDING' | 'PROCESSING' | 'PAID' | 'CANCELLED';
  displayStatus: InstallmentDisplayStatus;
  isOverdue: boolean;
  isPastGrace: boolean;
  paidAt: Timestamp | null;
  payment: { id: string; receiptNumber: string | null; method: string | null } | null;
}

export interface EnrollmentSummary {
  progressPercent: number;
  remainingInstallments: number;
  remainingAmount: Money;
  projectedBenefit: Money;
  projectedMaturityValue: Money;
  overdueCount: number;
  overdueAmount: Money;
  nextInstallment: InstallmentView | null;
  daysToMaturity: number;
}

export interface Enrollment {
  contributionModel?: string;
  contributionRules?: { minInstallmentAmount:string; maxInstallmentAmount:string; amountStep:string };
  id: string;
  enrollmentNumber: string;
  status: EnrollmentStatus;
  frequency: Frequency;
  installmentAmount: Money;
  installmentCount: number;
  totalContribution: Money;
  totalPaid: Money;
  paidInstallments: number;
  ledgerBalance: Money;
  /** Gold-accumulation enrollments credit weight at each payment's quoted rate. */
  accountingMode?: 'MONEY_SAVINGS' | 'GOLD_WEIGHT_ACCUMULATION';
  goldPurity?: 'K18' | 'K22' | 'K24' | null;
  goldBalance?: string;
  benefitCredited: Money;
  startDate: DateOnly;
  maturityDate: DateOnly;
  redeemByDate: DateOnly;
  termsSnapshot: SchemeTerm[];
  benefitsSnapshot: SchemeBenefit[];
  createdAt: Timestamp;
  scheme: { id: string; name: string; code: string; imageUrl: string | null; tagline?: string | null; allowPrematureRedemption?: boolean };
  customer?: { id: string; fullName: string; mobile: string; customerCode: string; email?: string | null };
  branch?: { id: string; name: string; code: string; city?: string; phone?: string | null } | null;
  installments?: InstallmentView[];
  redemptionRequests?: Redemption[];
  summary: EnrollmentSummary;
}

export interface DashboardEnrollment {
  id: string;
  enrollmentNumber: string;
  status: EnrollmentStatus;
  scheme: { id: string; name: string; imageUrl: string | null };
  installmentAmount: Money;
  installmentCount: number;
  paidInstallments: number;
  frequency: Frequency;
  totalPaid: Money;
  ledgerBalance: Money;
  accountingMode?: 'MONEY_SAVINGS' | 'GOLD_WEIGHT_ACCUMULATION';
  goldPurity?: 'K18' | 'K22' | 'K24' | null;
  goldBalance?: string;
  totalContribution: Money;
  startDate: DateOnly;
  maturityDate: DateOnly;
  summary: EnrollmentSummary;
}

export interface Offer {
  id: string;
  title: string;
  subtitle: string | null;
  description: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  validFrom: Timestamp;
  validTo: Timestamp | null;
  status: 'DRAFT' | 'ACTIVE' | 'EXPIRED' | 'ARCHIVED';
  sortOrder: number;
  offerType?: string;
  discountType?: 'NONE' | 'PERCENT' | 'FLAT';
  discountValue?: Money;
  applicableCategoryIds?: string[];
  applicableProductIds?: string[];
  terms?: string | null;
  bannerId?: string | null;
}

export interface GoldRate {
  id: string;
  purity: 'K18' | 'K22' | 'K24';
  ratePerGram: Money;
  effectiveFrom: Timestamp;
  source: string;
  createdAt: Timestamp;
  previousRate?: Money | null;
  change?: Money | null;
  changePercent?: Money | null;
  isSuperseded?: boolean;
  createdBy?: { id: string; name: string } | null;
}

export interface CurrentGoldRates {
  rates: GoldRate[];
  lastUpdated: Timestamp | null;
}

export interface CustomerDashboard {
  customer: { fullName: string; photoUrl: string | null; customerCode: string };
  /** Separate ledgers; `combined` is a display total. `family` is null when family savings is switched off. */
  savings: {
    individual: Money;
    family: Money | null;
    combined: Money;
    familyGroups: { id: string; name: string; code: string; balance: Money; status: string }[];
  };
  totals: { totalSaved: Money; totalPaid: Money; activePlans: number; overdueCount: number };
  primary: DashboardEnrollment | null;
  enrollments: DashboardEnrollment[];
  nextPayment: (InstallmentView & { enrollmentId: string; schemeName: string }) | null;
  unreadNotifications: number;
  goldRates: CurrentGoldRates;
  offers: Offer[];
}

// ─── Payments ────────────────────────────────────────────────────────────
export type PaymentStatus = 'INITIATED' | 'PENDING' | 'SUCCESS' | 'FAILED' | 'CANCELLED' | 'REFUNDED';
export type PaymentMethod = 'UPI' | 'CARD' | 'NET_BANKING' | 'WALLET' | 'CASH' | 'BANK_TRANSFER' | 'OTHER';

export interface Payment {
  id: string;
  status: PaymentStatus;
  channel: 'ONLINE' | 'COUNTER';
  amount: Money;
  goldRate?: string | null;
  goldPurity?: 'K18' | 'K22' | 'K24' | null;
  goldRateAt?: Timestamp | null;
  goldWeight?: string | null;
  currency: string;
  method: PaymentMethod | null;
  provider: string;
  receiptNumber: string | null;
  paidAt: Timestamp | null;
  createdAt: Timestamp;
  failureCode: string | null;
  failureReason: string | null;
  refundedAmount: Money;
  requiresAttention: boolean;
  installment: { id: string; sequence: number; dueDate: DateOnly; status: string };
  enrollment: { id: string; enrollmentNumber: string; installmentCount: number; schemeName: string; schemeId: string };
  customer: { id: string; fullName: string; mobile: string; customerCode: string };
  branch: { id: string; name: string; code: string } | null;
  checkout: { provider: 'sandbox' | 'razorpay'; keyId?: string; orderId: string; amountPaise: number; currency: string; expiresAt: Timestamp } | null;
}

export interface Receipt {
  receiptNumber: string;
  status: PaymentStatus;
  amount: Money;
  currency: string;
  method: PaymentMethod | null;
  channel: 'ONLINE' | 'COUNTER';
  paidAt: Timestamp;
  transactionId: string;
  paymentId: string;
  installment: { sequence: number; dueDate: DateOnly };
  installmentCount: number;
  enrollmentNumber: string;
  schemeName: string;
  /** Present for gold-accumulation plans: the historical rate used, never today's. */
  gold?: { purity: 'K18' | 'K22' | 'K24' | null; rate: string; rateAt: Timestamp; weight: string } | null;
  customer: { name: string; mobile: string; customerCode: string };
  branch: { id: string; name: string; code: string } | null;
  store: { name: string; legalName: string | null; logoUrl: string | null; address: string | null; gstin: string | null; supportPhone: string | null; supportEmail: string | null; websiteUrl: string | null };
}

export type TransactionCategory = 'INSTALLMENT' | 'REFUND' | 'ADJUSTMENT' | 'BENEFIT_CREDIT' | 'REDEMPTION';

export interface Transaction {
  id: string;
  kind: 'PAYMENT' | 'LEDGER';
  category: TransactionCategory;
  occurredAt: Timestamp;
  amount: Money;
  direction: 'CREDIT' | 'DEBIT';
  status: PaymentStatus | 'SUCCESS';
  method: PaymentMethod | null;
  channel: 'ONLINE' | 'COUNTER' | null;
  reference: string | null;
  enrollmentId: string;
  enrollmentNumber: string;
  schemeId: string;
  schemeName: string;
  installmentSequence: number | null;
  customerId: string;
  customerName?: string;
  hasReceipt: boolean;
}

export type LedgerType = 'INSTALLMENT_PAYMENT' | 'REFUND' | 'ADJUSTMENT' | 'BENEFIT_CREDIT' | 'REDEMPTION';

export interface LedgerEntry {
  id: string;
  entryNumber: string;
  type: LedgerType;
  direction: 'CREDIT' | 'DEBIT';
  amount: Money;
  balanceAfter: Money;
  goldWeight?: string;
  goldBalanceAfter?: string;
  description: string;
  reference: string | null;
  createdAt: Timestamp;
  enrollment: { id: string; enrollmentNumber: string; scheme: { name: string } };
  payment: { id: string; status: PaymentStatus; method: PaymentMethod | null; receiptNumber: string | null } | null;
  customer?: { id: string; fullName: string; customerCode: string };
}

// ─── Redemption ──────────────────────────────────────────────────────────
export type RedemptionStatus = 'REQUESTED' | 'UNDER_REVIEW' | 'APPROVED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';

export interface RedemptionQuote {
  enrollmentId: string;
  enrollmentNumber: string;
  schemeName: string;
  status: EnrollmentStatus;
  totalContribution: Money;
  ledgerBalance: Money;
  benefitAmount: Money;
  projectedBenefit: Money;
  eligibleAmount: Money;
  isPremature: boolean;
  isMatured: boolean;
  maturityDate: DateOnly;
  redeemByDate: DateOnly;
  paidInstallments: number;
  installmentCount: number;
  canRedeem: boolean;
  reasons: string[];
  conditions: string[];
}

export interface Redemption {
  id: string;
  requestNumber: string;
  status: RedemptionStatus;
  isPremature: boolean;
  totalContribution: Money;
  benefitAmount: Money;
  eligibleAmount: Money;
  preferredDate: DateOnly | null;
  customerNotes: string | null;
  reviewNotes: string | null;
  invoiceReference: string | null;
  createdAt: Timestamp;
  reviewedAt: Timestamp | null;
  completedAt: Timestamp | null;
  enrollmentId: string;
  enrollment?: { id: string; enrollmentNumber: string; scheme: { name: string } };
  customer?: { id: string; fullName: string; customerCode: string; mobile: string };
  preferredBranch?: { id: string; name: string } | null;
  reviewedBy?: { id: string; name: string } | null;
}

// ─── Notifications ───────────────────────────────────────────────────────
export type NotificationType = 'PAYMENT_REMINDER' | 'PAYMENT_SUCCESS' | 'PAYMENT_FAILURE' | 'SCHEME_UPDATE' | 'MATURITY_REMINDER' | 'OFFER' | 'ANNOUNCEMENT' | 'ORDER_UPDATE';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, string>;
  readAt: Timestamp | null;
  createdAt: Timestamp;
  customer?: { id: string; fullName: string; customerCode: string };
}

export interface NotificationPreferences {
  pushEnabled: boolean;
  paymentReminders: boolean;
  paymentUpdates: boolean;
  schemeUpdates: boolean;
  maturityReminders: boolean;
  offers: boolean;
  announcements: boolean;
  goldRateUpdates?: boolean;
  smsEnabled: boolean;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
}

export interface MeProfile {
  id: string;
  customerCode: string;
  fullName: string;
  mobile: string;
  email: string | null;
  pincode: string | null;
  photoUrl: string | null;
  status: string;
  createdAt: Timestamp;
  branch: { id: string; name: string; city: string; phone: string | null } | null;
  notificationPreference: NotificationPreferences | null;
}

// ─── Admin ───────────────────────────────────────────────────────────────
export type CustomerStatus = 'ACTIVE' | 'INACTIVE' | 'BLOCKED' | 'DELETION_REQUESTED' | 'DELETED';

export interface AdminCustomer {
  id: string;
  customerCode: string;
  fullName: string;
  mobile: string;
  email: string | null;
  pincode: string | null;
  dateOfBirth: DateOnly | null;
  photoUrl: string | null;
  status: CustomerStatus;
  createdAt: Timestamp;
  lastLoginAt: Timestamp | null;
  deletionRequestedAt: Timestamp | null;
  branchId: string | null;
  branch: { id: string; name: string; code?: string } | null;
  activeEnrollments?: number;
  totalSaved?: Money;
  addresses?: { id: string; line1: string; line2: string | null; city: string; state: string; pincode: string; isPrimary: boolean }[];
  stats?: {
    totalPaid: Money;
    currentBalance: Money;
    enrollmentsByStatus: Record<string, number>;
    openRedemptions: number;
    lastPayment: { paidAt: Timestamp; amount: Money } | null;
  };
}

export interface AdminInstallment extends InstallmentView {
  lastAttempt: { id: string; status: PaymentStatus; failureReason: string | null; createdAt: Timestamp } | null;
  enrollment: { id: string; enrollmentNumber: string; installmentCount: number; schemeName: string };
  customer: { id: string; fullName: string; mobile: string; customerCode: string };
  branch: { id: string; name: string } | null;
}

export interface DashboardKpis {
  totalCustomers: number;
  activeSchemes: number;
  activeEnrollments: number;
  todayCollections: { amount: Money; count: number };
  monthlyCollections: { amount: Money; count: number };
  overdueInstallments: { amount: Money; count: number };
  pendingPayments: number;
  pendingRedemptions: number;
  savingsHeld: Money;
  paymentsNeedingAttention: number;
}

export interface AdminDashboard {
  kpis: DashboardKpis;
  charts: {
    dailyCollections: { date: DateOnly; amount: Money; count: number }[];
    monthlyCollections: { month: string; amount: Money; count: number }[];
    schemePerformance: { schemeId: string; name: string; enrollments: number; active: number; collected: Money }[];
    customerGrowth: { month: string; newCustomers: number; total: number }[];
  };
}

export interface ReportResult extends Paginated<Record<string, string | number>> {
  title: string;
  columns: { key: string; label: string }[];
}

export interface AuditLog {
  id: string;
  actorType: 'USER' | 'CUSTOMER' | 'SYSTEM' | 'WEBHOOK';
  actorId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  oldValue: unknown;
  newValue: unknown;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: Timestamp;
}

export interface StaffUser {
  id: string;
  name: string;
  mobile: string;
  email: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'BLOCKED';
  branchId: string | null;
  branch: { id: string; name: string } | null;
  roles: { code: string; name: string; rank: number }[];
  lastLoginAt: Timestamp | null;
  username?: string | null;
  hasPassword?: boolean;
  lockedUntil?: Timestamp | null;
}

export interface Role {
  id: string;
  code: string;
  name: string;
  description: string | null;
  rank: number;
  permissions: string[];
  tenantId?: string | null;
  custom?: boolean;
  assignable?: boolean;
  users?: number;
}

export interface Adjustment {
  id: string;
  direction: 'CREDIT' | 'DEBIT';
  amount: Money;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNotes: string | null;
  createdAt: Timestamp;
  reviewedAt: Timestamp | null;
  enrollment: { id: string; enrollmentNumber: string; customer: { fullName: string; customerCode: string } };
  requestedBy: { id: string; name: string };
  reviewedBy: { id: string; name: string } | null;
}

export interface SupportRequest {
  id: string;
  category: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  createdAt: Timestamp;
  customer: { id: string; fullName: string; mobile: string; customerCode: string } | null;
}

// ─── Customer app configuration (admin-controlled) ──────────────────────
export type FeatureVisibility = 'VISIBLE' | 'HIDDEN' | 'DISABLED';
export type FeatureKey = 'familySavings' | 'rewards' | 'home' | 'schemes' | 'savings' | 'shop' | 'transactions' | 'goldRates' | 'orders' | 'offers' | 'notifications' | 'redemption' | 'contactUs' | 'profile';

export interface NavItem {
  key: string;
  clientKey: FeatureKey;
  label: string;
  icon: string | null;
  route: string;
  placement: 'BOTTOM' | 'MENU' | 'NONE';
  order: number;
}

export interface HomeSection {
  key: string;
  title: string;
  sortOrder: number;
  config: Record<string, unknown>;
}

export interface Banner {
  id: string;
  name: string;
  title: string | null;
  subtitle: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  desktopImageUrl: string | null;
  ctaText: string | null;
  ctaLink: string | null;
  priority: number;
}

export interface CustomerAppConfig {
  store: Partial<Store>;
  currency: string;
  defaultBranchId: string | null;
  shopLabel: 'Shop' | 'Shopping';
  features: Record<FeatureKey, boolean>;
  navigation: NavItem[];
  homepage: HomeSection[];
  banners: Banner[];
}

// ─── Ecommerce ──────────────────────────────────────────────────────────
export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'OUT_OF_STOCK' | 'INACTIVE' | 'ARCHIVED';
export type MetalType = 'GOLD' | 'SILVER' | 'PLATINUM' | 'DIAMOND' | 'OTHER';
export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'PROCESSING' | 'READY_FOR_PICKUP' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED' | 'RETURN_REQUESTED' | 'RETURNED';
export type OrderPaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface ProductPrice {
  mrp: Money | null;
  price: Money;
  discount: Money;
  finalPrice: Money;
  offer: { id: string; title: string } | null;
  breakdown: {
    mode: 'FIXED' | 'RATE_LINKED';
    goldRate: Money | null;
    metalValue: Money | null;
    wastage: Money | null;
    making: Money;
    stones: Money;
    other: Money;
    tax: Money | null;
    taxPercent: Money;
  };
}

export interface ProductCard {
  id: string;
  name: string;
  sku: string;
  shortDescription: string | null;
  metal: MetalType;
  purity: string | null;
  netWeight: Money | null;
  grossWeight: Money | null;
  category: { id: string; name: string; slug: string } | null;
  images: { url: string; alt: string | null }[];
  isFeatured: boolean;
  isNewArrival: boolean;
  isBestSeller: boolean;
  pricing: ProductPrice;
  inStock: boolean;
  lowStock: boolean;
  wishlisted: boolean;
}

export interface ProductDetail extends Omit<ProductCard, 'images' | 'lowStock'> {
  description: string | null;
  stoneWeight: Money | null;
  tags: string[];
  videoUrl: string | null;
  status: ProductStatus;
  images: { id: string; url: string; alt: string | null }[];
  subcategory: { id: string; name: string; slug: string } | null;
  collection: { id: string; name: string; slug: string } | null;
  branch: { id: string; name: string; city: string; phone: string | null; address: string } | null;
  variants: { id: string; name: string; sku: string; netWeight: Money | null; pricing: ProductPrice; inStock: boolean }[];
  related: ProductCard[];
}

export interface ShopCategory {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  description: string | null;
  productCount: number;
  children?: ShopCategory[];
}

export interface ShopCatalog {
  categories: ShopCategory[];
  collections: { id: string; name: string; slug: string; imageUrl: string | null; description: string | null }[];
}

export interface CartLine {
  id: string;
  quantity: number;
  product: { id: string; name: string; sku: string; purity: string | null; netWeight: Money | null; imageUrl: string | null };
  variant: { id: string; name: string } | null;
  pricing: ProductPrice;
  lineTotal: Money;
  available: boolean;
  stock: number;
  message: string | null;
}

export interface Cart {
  items: CartLine[];
  itemCount: number;
  subtotal: Money;
  discount: Money;
  total: Money;
}

export interface OrderItem {
  id: string;
  productId: string;
  name: string;
  sku: string;
  variantName: string | null;
  imageUrl: string | null;
  purity: string | null;
  netWeight: Money | null;
  unitPrice: Money;
  discount: Money;
  quantity: number;
  lineTotal: Money;
}

export interface OrderHistoryEntry {
  id: string;
  fromStatus: OrderStatus | null;
  toStatus: OrderStatus;
  note: string | null;
  actorType: 'USER' | 'CUSTOMER' | 'SYSTEM' | 'WEBHOOK';
  actorName: string | null;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: OrderPaymentStatus;
  paymentMode: string;
  paymentMethod: PaymentMethod | null;
  paymentReference: string | null;
  paidAt: string | null;
  fulfilment: 'PICKUP' | 'DELIVERY';
  subtotal: Money;
  discountTotal: Money;
  couponCode?: string | null;
  couponDiscount?: Money;
  shippingTotal: Money;
  total: Money;
  customerNotes: string | null;
  cancelReason: string | null;
  placedAt: string;
  createdAt: string;
  itemCount?: number;
  items: OrderItem[];
  address?: { fullName: string; mobile: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; pincode: string } | null;
  statusHistory?: OrderHistoryEntry[];
  branch?: { id: string; name: string; city?: string; phone?: string | null; address?: string; openingHours?: string | null } | null;
  customer?: { id: string; fullName: string; mobile: string; customerCode: string; email?: string | null };
  canCancel?: boolean;
  nextStatuses?: OrderStatus[];
}

export interface Testimonial {
  name: string;
  location: string | null;
  quote: string;
  rating: number | null;
}
