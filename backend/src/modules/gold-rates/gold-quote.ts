import { GoldPurity, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { Db } from '../../prisma/prisma.service';

export const GOLD_MODE = 'GOLD_WEIGHT_ACCUMULATION';

/** Latest published rate for a purity; a correction (newer row for the same moment) wins. */
export async function quoteGold(db: Db, tenantId: string, purity: GoldPurity, at = new Date()) {
  const rate = await db.goldRate.findFirst({
    where: { tenantId, purity, effectiveFrom: { lte: at } },
    orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
  });
  if (!rate) throw AppException.conflict('NO_GOLD_RATE', 'The showroom must publish a gold rate before this payment can be taken');
  return { goldRate: rate.ratePerGram, goldPurity: purity, goldRateAt: rate.effectiveFrom };
}

/** Quote fields for a new payment, or nothing for money-savings enrollments. */
export async function paymentGoldQuote(db: Db, enrollment: { tenantId: string; accountingMode: string; goldPurity: GoldPurity | null }) {
  if (enrollment.accountingMode !== GOLD_MODE || !enrollment.goldPurity) return {};
  return quoteGold(db, enrollment.tenantId, enrollment.goldPurity);
}

/** Weight credited for an amount at a quoted rate: 6 decimals, rounded down in the customer's disfavour by at most 1 mg. */
export function goldWeight(amount: Prisma.Decimal.Value, rate: Prisma.Decimal.Value) {
  return new Prisma.Decimal(amount).div(rate).toDecimalPlaces(6, Prisma.Decimal.ROUND_DOWN);
}
