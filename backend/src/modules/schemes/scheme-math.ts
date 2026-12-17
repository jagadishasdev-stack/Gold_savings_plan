import { BenefitType, InstallmentFrequency, Prisma } from '@prisma/client';
import { addDaysUTC, addPeriods } from '../../common/utils/dates';
import { money, ZERO } from '../../common/utils/money';

type D = Prisma.Decimal;

export interface SchemeAmountRules {
  minInstallmentAmount: Prisma.Decimal.Value;
  maxInstallmentAmount: Prisma.Decimal.Value;
  amountStep: Prisma.Decimal.Value;
}

export interface BenefitLike {
  type: BenefitType;
  title: string;
  value: Prisma.Decimal.Value;
}

/** Returns an error message, or null when the amount is allowed by the scheme. */
export function validateInstallmentAmount(rules: SchemeAmountRules, amount: Prisma.Decimal.Value): string | null {
  const a = new Prisma.Decimal(amount);
  const min = new Prisma.Decimal(rules.minInstallmentAmount);
  const max = new Prisma.Decimal(rules.maxInstallmentAmount);
  const step = new Prisma.Decimal(rules.amountStep);
  if (a.decimalPlaces() > 2) return 'Amount can have at most 2 decimal places';
  if (a.lt(min) || a.gt(max)) return `Installment must be between ₹${min.toFixed(0)} and ₹${max.toFixed(0)}`;
  if (!a.minus(min).mod(step).isZero()) return `Installment must be in multiples of ₹${step.toFixed(0)} above ₹${min.toFixed(0)}`;
  return null;
}

export interface ScheduleRow {
  sequence: number;
  dueDate: Date;
  amount: D;
}

export function buildSchedule(startDate: Date, frequency: InstallmentFrequency, count: number, amount: Prisma.Decimal.Value): ScheduleRow[] {
  const a = money(amount);
  return Array.from({ length: count }, (_, i) => ({ sequence: i + 1, dueDate: addPeriods(startDate, frequency, i), amount: a }));
}

/** Maturity is one full period after the final installment, plus any extra days configured. */
export function maturityDate(startDate: Date, frequency: InstallmentFrequency, count: number, extraDays = 0): Date {
  return addDaysUTC(addPeriods(startDate, frequency, count), extraDays);
}

export function totalContribution(amount: Prisma.Decimal.Value, count: number): D {
  return money(new Prisma.Decimal(amount).mul(count));
}

/**
 * Monetary benefit credited at maturity when every installment has been paid.
 * Non-monetary benefits (making-charge discounts, informational) contribute 0.
 */
export function monetaryBenefit(benefits: BenefitLike[], installmentAmount: Prisma.Decimal.Value, count: number): D {
  const total = totalContribution(installmentAmount, count);
  return money(
    benefits.reduce((sum, b) => {
      const v = new Prisma.Decimal(b.value);
      switch (b.type) {
        case 'BONUS_INSTALLMENT':
          return sum.plus(v.mul(installmentAmount));
        case 'PERCENT_OF_CONTRIBUTION':
          return sum.plus(total.mul(v).div(100));
        case 'FIXED_AMOUNT':
          return sum.plus(v);
        default:
          return sum;
      }
    }, ZERO),
  );
}

export function progressPercent(paid: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(100, Math.floor((paid * 100) / count));
}
