/**
 * Display formatting only. Monetary values arrive from the API as decimal
 * strings and are never used in arithmetic on the client.
 */
export type Money = string | number | null | undefined;

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('en-IN');

export function formatMoney(value: Money, opts: { whole?: boolean } = {}): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '—';
  const hasPaise = !opts.whole && Math.round(n * 100) % 100 !== 0;
  return hasPaise ? inr.format(n) : inrWhole.format(n);
}

/** Splits ₹55,000.50 into symbol / whole / fraction for typographic display. */
export function moneyParts(value: Money) {
  const text = formatMoney(value);
  const m = text.match(/^(-?)(₹)\s?([\d,]+)(\.\d+)?$/);
  if (!m) return { sign: '', symbol: '₹', whole: text, fraction: '' };
  return { sign: m[1], symbol: m[2], whole: m[3], fraction: m[4] ?? '' };
}

export const formatNumber = (n: number | string) => num.format(Number(n));

/** Dates from the API are either YYYY-MM-DD (calendar dates) or ISO timestamps. */
function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
}

export function formatDate(value: string | Date | null | undefined, style: 'short' | 'long' = 'short'): string {
  if (!value) return '—';
  const d = toDate(value);
  return new Intl.DateTimeFormat('en-IN', style === 'long' ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(toDate(value));
}

/** Audit timestamps always use the store's business timezone, including seconds. */
export function formatAuditTime(value: string): string {
  return `${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(toDate(value))} IST`;
}

export function formatTime(value: string | Date): string {
  return new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(toDate(value));
}

export function formatRelative(value: string | Date): string {
  const d = toDate(value);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return 'Just now';
  if (diff < 3600) return `${Math.floor(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} h ago`;
  if (diff < 7 * 86400) return `${Math.floor(diff / 86400)} d ago`;
  return formatDate(d);
}

export function formatMonth(value: string): string {
  const [y, m] = value.split('-').map(Number);
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: '2-digit' }).format(new Date(y, m - 1, 1));
}

export function maskMobile(mobile?: string | null) {
  if (!mobile) return '';
  const d = mobile.replace(/\D/g, '');
  return d.length >= 10 ? `+91 ${d.slice(-10, -5)} ${d.slice(-5)}` : mobile;
}

export function initials(name?: string | null) {
  if (!name) return '·';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
}

export const purityLabel = (p: string) => `${p.replace('K', '')}K`;

export const ordinal = (n: number) => String(n).padStart(2, '0');
