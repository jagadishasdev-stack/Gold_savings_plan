export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'brand';

interface StatusMeta {
  label: string;
  tone: Tone;
}

const m = (label: string, tone: Tone): StatusMeta => ({ label, tone });

export const PAYMENT_STATUS: Record<string, StatusMeta> = {
  INITIATED: m('Initiated', 'neutral'),
  PENDING: m('Pending', 'warning'),
  SUCCESS: m('Success', 'success'),
  FAILED: m('Failed', 'danger'),
  CANCELLED: m('Cancelled', 'neutral'),
  REFUNDED: m('Refunded', 'info'),
};

export const INSTALLMENT_STATUS: Record<string, StatusMeta> = {
  PAID: m('Paid', 'success'),
  DUE: m('Due today', 'brand'),
  UPCOMING: m('Upcoming', 'neutral'),
  OVERDUE: m('Overdue', 'danger'),
  PROCESSING: m('Processing', 'warning'),
  CANCELLED: m('Cancelled', 'neutral'),
  PENDING: m('Pending', 'warning'),
};

export const ENROLLMENT_STATUS: Record<string, StatusMeta> = {
  PENDING_PAYMENT: m('Awaiting first payment', 'warning'),
  ACTIVE: m('Active', 'success'),
  COMPLETED: m('All paid', 'brand'),
  MATURED: m('Matured', 'brand'),
  REDEEMED: m('Redeemed', 'info'),
  CANCELLED: m('Cancelled', 'neutral'),
};

export const SCHEME_STATUS: Record<string, StatusMeta> = {
  DRAFT: m('Draft', 'neutral'),
  ACTIVE: m('Active', 'success'),
  PAUSED: m('Paused', 'warning'),
  CLOSED: m('Closed', 'info'),
  ARCHIVED: m('Archived', 'neutral'),
};

export const REDEMPTION_STATUS: Record<string, StatusMeta> = {
  REQUESTED: m('Requested', 'warning'),
  UNDER_REVIEW: m('Under review', 'info'),
  APPROVED: m('Approved', 'brand'),
  COMPLETED: m('Completed', 'success'),
  REJECTED: m('Rejected', 'danger'),
  CANCELLED: m('Cancelled', 'neutral'),
};

export const CUSTOMER_STATUS: Record<string, StatusMeta> = {
  ACTIVE: m('Active', 'success'),
  INACTIVE: m('Inactive', 'neutral'),
  BLOCKED: m('Blocked', 'danger'),
  DELETION_REQUESTED: m('Deletion requested', 'warning'),
  DELETED: m('Deleted', 'neutral'),
};

export const GENERIC_STATUS: Record<string, StatusMeta> = {
  ACTIVE: m('Active', 'success'),
  INACTIVE: m('Inactive', 'neutral'),
  BLOCKED: m('Blocked', 'danger'),
  PENDING: m('Pending', 'warning'),
  APPROVED: m('Approved', 'success'),
  REJECTED: m('Rejected', 'danger'),
  OPEN: m('Open', 'warning'),
  IN_PROGRESS: m('In progress', 'info'),
  RESOLVED: m('Resolved', 'success'),
  CLOSED: m('Closed', 'neutral'),
  DRAFT: m('Draft', 'neutral'),
  EXPIRED: m('Expired', 'neutral'),
  ARCHIVED: m('Archived', 'neutral'),
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  UPI: 'UPI',
  CARD: 'Card',
  NET_BANKING: 'Net Banking',
  WALLET: 'Wallet',
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  OTHER: 'Other',
};

export const TRANSACTION_CATEGORY_LABEL: Record<string, string> = {
  INSTALLMENT: 'Installment',
  INSTALLMENT_PAYMENT: 'Installment',
  REFUND: 'Refund',
  ADJUSTMENT: 'Adjustment',
  BENEFIT_CREDIT: 'Scheme benefit',
  REDEMPTION: 'Redemption',
};

export const NOTIFICATION_LABEL: Record<string, string> = {
  PAYMENT_REMINDER: 'Payment reminder',
  PAYMENT_SUCCESS: 'Payment success',
  PAYMENT_FAILURE: 'Payment failed',
  SCHEME_UPDATE: 'Scheme update',
  MATURITY_REMINDER: 'Maturity',
  OFFER: 'Offer',
  ANNOUNCEMENT: 'Announcement',
  ORDER_UPDATE: 'Order update',
};

export const ORDER_STATUS: Record<string, StatusMeta> = {
  PLACED: m('Placed', 'warning'),
  CONFIRMED: m('Confirmed', 'info'),
  PROCESSING: m('Processing', 'info'),
  READY_FOR_PICKUP: m('Ready for pickup', 'brand'),
  SHIPPED: m('Shipped', 'brand'),
  DELIVERED: m('Delivered', 'success'),
  CANCELLED: m('Cancelled', 'neutral'),
  RETURN_REQUESTED: m('Return requested', 'warning'),
  RETURNED: m('Returned', 'neutral'),
};

export const ORDER_PAYMENT_STATUS: Record<string, StatusMeta> = {
  PENDING: m('Payment pending', 'warning'),
  PAID: m('Paid', 'success'),
  FAILED: m('Payment failed', 'danger'),
  REFUNDED: m('Refunded', 'info'),
};

export const PRODUCT_STATUS: Record<string, StatusMeta> = {
  DRAFT: m('Draft', 'neutral'),
  ACTIVE: m('Active', 'success'),
  OUT_OF_STOCK: m('Out of stock', 'warning'),
  INACTIVE: m('Inactive', 'neutral'),
  ARCHIVED: m('Archived', 'neutral'),
};

export const BANNER_STATUS: Record<string, StatusMeta> = {
  DRAFT: m('Draft', 'neutral'),
  ACTIVE: m('Active', 'success'),
  INACTIVE: m('Inactive', 'neutral'),
};

export const FEATURE_VISIBILITY: Record<string, StatusMeta> = {
  VISIBLE: m('Visible', 'success'),
  HIDDEN: m('Hidden from menu', 'info'),
  DISABLED: m('Disabled', 'danger'),
};

export const CAMPAIGN_STATUS: Record<string, StatusMeta> = {
  SCHEDULED: m('Scheduled', 'info'),
  SENDING: m('Sending', 'warning'),
  SENT: m('Sent', 'success'),
  CANCELLED: m('Cancelled', 'neutral'),
  FAILED: m('Failed', 'danger'),
};

export const EXPORT_STATUS: Record<string, StatusMeta> = {
  QUEUED: m('Queued', 'neutral'),
  PROCESSING: m('Preparing', 'warning'),
  COMPLETED: m('Ready', 'success'),
  FAILED: m('Failed', 'danger'),
};

export const BENEFIT_TYPE_LABEL: Record<string, string> = {
  BONUS_INSTALLMENT: 'Installments added by store',
  PERCENT_OF_CONTRIBUTION: '% of total contribution',
  FIXED_AMOUNT: 'Fixed amount',
  MAKING_CHARGE_DISCOUNT: 'Making-charge discount (%)',
  INFORMATIONAL: 'Informational',
  GIFT: 'Gift (value in ₹, not credited)',
};

export const DOCUMENT_ROUTES: Record<string, { label: string; slug: string }> = {
  TERMS: { label: 'Terms & Conditions', slug: 'terms' },
  PRIVACY: { label: 'Privacy Policy', slug: 'privacy' },
  REFUND: { label: 'Refund Policy', slug: 'refund' },
  CANCELLATION: { label: 'Cancellation Policy', slug: 'cancellation' },
  ABOUT: { label: 'About Us', slug: 'about' },
  CONTACT: { label: 'Contact Us', slug: 'contact-us' },
  SCHEME_TERMS: { label: 'Scheme Terms', slug: 'scheme-terms' },
  FAMILY_TERMS: { label: 'Family Scheme Terms', slug: 'family-terms' },
  FAQ: { label: 'FAQ', slug: 'faq' },
  SHIPPING: { label: 'Shipping & Pickup', slug: 'shipping' },
};
