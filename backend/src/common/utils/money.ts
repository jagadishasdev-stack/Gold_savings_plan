import { Prisma } from '@prisma/client';

export const Decimal = Prisma.Decimal;
export type Decimal = Prisma.Decimal;

export const ZERO = new Prisma.Decimal(0);

export const money = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

/** Converts rupees to integer paise for gateways (never via floating point). */
export const toPaise = (v: Prisma.Decimal.Value): number => {
  const paise = new Prisma.Decimal(v).mul(100);
  if (!paise.isInteger()) throw new Error(`Amount ${v} has more than 2 decimal places`);
  return paise.toNumber();
};

export const fromPaise = (paise: number | string): Prisma.Decimal => new Prisma.Decimal(paise).div(100);

/** Human readable INR used in notifications / PDFs (grouping in Indian style). */
export function formatINR(v: Prisma.Decimal.Value): string {
  const d = money(v);
  const [intPart, frac] = d.toFixed(2).split('.');
  const neg = intPart.startsWith('-');
  const digits = neg ? intPart.slice(1) : intPart;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const grouped = rest ? `${rest},${last3}` : last3;
  return `${neg ? '-' : ''}₹${grouped}${frac === '00' ? '' : `.${frac}`}`;
}
