/**
 * Calendar helpers. Business dates (due dates, maturity) are stored as SQL DATE
 * and handled as UTC-midnight Date objects representing the business-local day.
 */
const TZ = process.env.TZ_BUSINESS ?? 'Asia/Kolkata';

export function businessToday(now = new Date(), timeZone = TZ): Date {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return new Date(`${parts}T00:00:00.000Z`);
}

export function addMonthsUTC(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(date.getUTCDate(), lastDay)));
}

export function addDaysUTC(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

export function addPeriods(date: Date, frequency: 'MONTHLY' | 'WEEKLY', n: number): Date {
  return frequency === 'WEEKLY' ? addDaysUTC(date, 7 * n) : addMonthsUTC(date, n);
}

export const toDateOnly = (d: Date) => d.toISOString().slice(0, 10);

export function parseDateOnly(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error(`Invalid date ${value}`);
  return new Date(`${value}T00:00:00.000Z`);
}

export function formatDisplayDate(d: Date): string {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

export function formatDisplayDateTime(d: Date, timeZone = TZ): string {
  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone }).format(d);
}
