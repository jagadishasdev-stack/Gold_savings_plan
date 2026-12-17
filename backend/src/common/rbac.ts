/**
 * Canonical permission catalogue and default role grants. Seeded into the
 * roles/permissions tables; the guard reads permissions from the access token.
 */
export const PERMISSIONS = {
  FAMILY_READ: 'family.read',
  FAMILY_CONFIGURE: 'family.configure',
  FAMILY_FULFILL: 'family.fulfill',
  FAMILY_REDEEM: 'family.redeem',
  DASHBOARD_VIEW: 'dashboard.view',
  CUSTOMERS_READ: 'customers.read',
  CUSTOMERS_CREATE: 'customers.create',
  CUSTOMERS_UPDATE: 'customers.update',
  CUSTOMERS_DEACTIVATE: 'customers.deactivate',
  SCHEMES_READ: 'schemes.read',
  SCHEMES_CREATE: 'schemes.create',
  SCHEMES_UPDATE: 'schemes.update',
  SCHEMES_PUBLISH: 'schemes.publish',
  ENROLLMENTS_READ: 'enrollments.read',
  ENROLLMENTS_CREATE: 'enrollments.create',
  ENROLLMENTS_CANCEL: 'enrollments.cancel',
  INSTALLMENTS_READ: 'installments.read',
  PAYMENTS_READ: 'payments.read',
  PAYMENTS_RECORD: 'payments.record',
  PAYMENTS_REFUND: 'payments.refund',
  TRANSACTIONS_READ: 'transactions.read',
  LEDGER_READ: 'ledger.read',
  ADJUSTMENTS_REQUEST: 'adjustments.request',
  ADJUSTMENTS_APPROVE: 'adjustments.approve',
  GOLD_RATES_MANAGE: 'gold_rates.manage',
  REDEMPTIONS_READ: 'redemptions.read',
  REDEMPTIONS_REVIEW: 'redemptions.review',
  REDEMPTIONS_APPROVE: 'redemptions.approve',
  OFFERS_READ: 'offers.read',
  OFFERS_MANAGE: 'offers.manage',
  NOTIFICATIONS_READ: 'notifications.read',
  NOTIFICATIONS_SEND: 'notifications.send',
  BRANCHES_READ: 'branches.read',
  BRANCHES_MANAGE: 'branches.manage',
  USERS_READ: 'users.read',
  USERS_MANAGE: 'users.manage',
  ROLES_READ: 'roles.read',
  REPORTS_READ: 'reports.read',
  REPORTS_EXPORT: 'reports.export',
  SETTINGS_READ: 'settings.read',
  SETTINGS_MANAGE: 'settings.manage',
  AUDIT_LOGS_READ: 'audit_logs.read',
  SUPPORT_MANAGE: 'support.manage',
  TENANTS_MANAGE: 'tenants.manage',
  // Ecommerce
  PRODUCTS_READ: 'products.read',
  PRODUCTS_CREATE: 'products.create',
  PRODUCTS_UPDATE: 'products.update',
  PRODUCTS_DELETE: 'products.delete',
  INVENTORY_MANAGE: 'inventory.manage',
  ORDERS_READ: 'orders.read',
  ORDERS_UPDATE: 'orders.update',
  // Customer app control & content
  BANNERS_MANAGE: 'banners.manage',
  CONTENT_MANAGE: 'content.manage',
  APP_FEATURES_READ: 'app_features.read',
  APP_FEATURES_UPDATE: 'app_features.update',
  ROLES_MANAGE: 'roles.manage',
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL = Object.values(PERMISSIONS) as PermissionCode[];
const P = PERMISSIONS;

export const ROLE_CODES = ['SUPER_ADMIN', 'TENANT_ADMIN', 'BRANCH_ADMIN', 'MANAGER', 'STAFF', 'CUSTOMER'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_DEFINITIONS: Record<RoleCode, { name: string; rank: number; description: string; permissions: PermissionCode[] }> = {
  SUPER_ADMIN: { name: 'Super Admin', rank: 0, description: 'Platform operator with access to every tenant', permissions: ALL },
  TENANT_ADMIN: {
    name: 'Tenant Admin',
    rank: 10,
    description: 'Full control of one jewellery company',
    permissions: ALL.filter((p) => p !== P.TENANTS_MANAGE),
  },
  BRANCH_ADMIN: {
    name: 'Branch Admin',
    rank: 20,
    description: 'Manages a single branch',
    permissions: [
      P.FAMILY_READ, P.FAMILY_FULFILL, P.FAMILY_REDEEM, P.DASHBOARD_VIEW, P.CUSTOMERS_READ, P.CUSTOMERS_CREATE, P.CUSTOMERS_UPDATE, P.CUSTOMERS_DEACTIVATE,
      P.SCHEMES_READ, P.ENROLLMENTS_READ, P.ENROLLMENTS_CREATE, P.ENROLLMENTS_CANCEL,
      P.INSTALLMENTS_READ, P.PAYMENTS_READ, P.PAYMENTS_RECORD, P.TRANSACTIONS_READ, P.LEDGER_READ,
      P.ADJUSTMENTS_REQUEST, P.ADJUSTMENTS_APPROVE, P.REDEMPTIONS_READ, P.REDEMPTIONS_REVIEW, P.REDEMPTIONS_APPROVE,
      P.OFFERS_READ, P.NOTIFICATIONS_READ, P.NOTIFICATIONS_SEND, P.BRANCHES_READ, P.USERS_READ, P.ROLES_READ,
      P.REPORTS_READ, P.REPORTS_EXPORT, P.SETTINGS_READ, P.AUDIT_LOGS_READ, P.SUPPORT_MANAGE,
      P.PRODUCTS_READ, P.INVENTORY_MANAGE, P.ORDERS_READ, P.ORDERS_UPDATE, P.APP_FEATURES_READ,
    ],
  },
  MANAGER: {
    name: 'Manager',
    rank: 30,
    description: 'Approves financial operations and manages gold rates',
    permissions: [
      P.FAMILY_READ, P.FAMILY_FULFILL, P.FAMILY_REDEEM, P.DASHBOARD_VIEW, P.CUSTOMERS_READ, P.CUSTOMERS_CREATE, P.CUSTOMERS_UPDATE, P.SCHEMES_READ,
      P.ENROLLMENTS_READ, P.ENROLLMENTS_CREATE, P.INSTALLMENTS_READ, P.PAYMENTS_READ, P.PAYMENTS_RECORD, P.PAYMENTS_REFUND,
      P.TRANSACTIONS_READ, P.LEDGER_READ, P.ADJUSTMENTS_REQUEST, P.ADJUSTMENTS_APPROVE, P.GOLD_RATES_MANAGE,
      P.REDEMPTIONS_READ, P.REDEMPTIONS_REVIEW, P.REDEMPTIONS_APPROVE, P.OFFERS_READ, P.OFFERS_MANAGE,
      P.NOTIFICATIONS_READ, P.NOTIFICATIONS_SEND, P.BRANCHES_READ, P.REPORTS_READ, P.REPORTS_EXPORT, P.SUPPORT_MANAGE,
      P.PRODUCTS_READ, P.PRODUCTS_CREATE, P.PRODUCTS_UPDATE, P.INVENTORY_MANAGE, P.ORDERS_READ, P.ORDERS_UPDATE,
      P.BANNERS_MANAGE, P.APP_FEATURES_READ,
    ],
  },
  STAFF: {
    name: 'Staff',
    rank: 40,
    description: 'Showroom staff handling customers and counter collections',
    permissions: [
      P.CUSTOMERS_READ, P.CUSTOMERS_CREATE, P.CUSTOMERS_UPDATE, P.SCHEMES_READ,
      P.ENROLLMENTS_READ, P.ENROLLMENTS_CREATE, P.INSTALLMENTS_READ, P.PAYMENTS_READ, P.PAYMENTS_RECORD,
      P.TRANSACTIONS_READ, P.LEDGER_READ, P.ADJUSTMENTS_REQUEST, P.REDEMPTIONS_READ, P.REDEMPTIONS_REVIEW,
      P.OFFERS_READ, P.BRANCHES_READ, P.SUPPORT_MANAGE, P.PRODUCTS_READ, P.ORDERS_READ, P.ORDERS_UPDATE,
    ],
  },
  CUSTOMER: { name: 'Customer', rank: 100, description: 'Scheme member (customer app)', permissions: [] },
};

/** Human-readable grouping used by the Roles & Permissions screen. */
export const PERMISSION_GROUPS: { group: string; codes: PermissionCode[] }[] = [
  { group: 'Dashboard & reports', codes: [P.DASHBOARD_VIEW, P.REPORTS_READ, P.REPORTS_EXPORT] },
  { group: 'Customers', codes: [P.CUSTOMERS_READ, P.CUSTOMERS_CREATE, P.CUSTOMERS_UPDATE, P.CUSTOMERS_DEACTIVATE, P.SUPPORT_MANAGE] },
  { group: 'Family savings', codes: [P.FAMILY_READ, P.FAMILY_CONFIGURE, P.FAMILY_FULFILL, P.FAMILY_REDEEM] },
  { group: 'Savings', codes: [P.SCHEMES_READ, P.SCHEMES_CREATE, P.SCHEMES_UPDATE, P.SCHEMES_PUBLISH, P.ENROLLMENTS_READ, P.ENROLLMENTS_CREATE, P.ENROLLMENTS_CANCEL, P.INSTALLMENTS_READ, P.REDEMPTIONS_READ, P.REDEMPTIONS_REVIEW, P.REDEMPTIONS_APPROVE] },
  { group: 'Finance', codes: [P.PAYMENTS_READ, P.PAYMENTS_RECORD, P.PAYMENTS_REFUND, P.TRANSACTIONS_READ, P.LEDGER_READ, P.ADJUSTMENTS_REQUEST, P.ADJUSTMENTS_APPROVE] },
  { group: 'Ecommerce', codes: [P.PRODUCTS_READ, P.PRODUCTS_CREATE, P.PRODUCTS_UPDATE, P.PRODUCTS_DELETE, P.INVENTORY_MANAGE, P.ORDERS_READ, P.ORDERS_UPDATE] },
  { group: 'Marketing & content', codes: [P.OFFERS_READ, P.OFFERS_MANAGE, P.BANNERS_MANAGE, P.NOTIFICATIONS_READ, P.NOTIFICATIONS_SEND, P.CONTENT_MANAGE] },
  { group: 'Gold', codes: [P.GOLD_RATES_MANAGE] },
  { group: 'App control', codes: [P.APP_FEATURES_READ, P.APP_FEATURES_UPDATE] },
  { group: 'System', codes: [P.BRANCHES_READ, P.BRANCHES_MANAGE, P.USERS_READ, P.USERS_MANAGE, P.ROLES_READ, P.ROLES_MANAGE, P.SETTINGS_READ, P.SETTINGS_MANAGE, P.AUDIT_LOGS_READ, P.TENANTS_MANAGE] },
];
