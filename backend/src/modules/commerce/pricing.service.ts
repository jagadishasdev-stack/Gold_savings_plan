import { Injectable, Logger } from '@nestjs/common';
import { GoldPurity, Offer, Prisma, Product } from '@prisma/client';
import { Db, PrismaService } from '../../prisma/prisma.service';
import { money, ZERO } from '../../common/utils/money';

type D = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

type PricedFields = Pick<
  Product,
  'pricingMode' | 'metal' | 'purity' | 'netWeight' | 'wastagePercent' | 'makingCharges' | 'stoneCharges' | 'otherCharges' | 'taxPercent' | 'mrp' | 'offerPrice'
>;

export interface PriceBreakdown {
  mode: 'FIXED' | 'RATE_LINKED';
  goldRate: string | null;
  metalValue: string | null;
  wastage: string | null;
  making: string;
  stones: string;
  other: string;
  tax: string | null;
  taxPercent: string;
}

export interface ProductPrice {
  /** Compare-at price (MRP) when higher than the selling price */
  mrp: string | null;
  /** Selling price before any promotion */
  price: string;
  /** Promotion discount per unit */
  discount: string;
  /** What the customer pays per unit */
  finalPrice: string;
  offer: { id: string; title: string } | null;
  breakdown: PriceBreakdown;
}

export type LiveOffer = Pick<Offer, 'id' | 'title' | 'discountType' | 'discountValue' | 'applicableCategoryIds' | 'applicableProductIds'>;

/** "22K" / "K22" / "916" → GoldPurity used by the rate board. */
export function purityToRate(purity: string | null | undefined): GoldPurity | null {
  const p = (purity ?? '').toUpperCase().replace(/\s/g, '');
  if (['24K', 'K24', '999', '995'].includes(p)) return 'K24';
  if (['22K', 'K22', '916'].includes(p)) return 'K22';
  if (['18K', 'K18', '750'].includes(p)) return 'K18';
  return null;
}

/**
 * All product prices are computed here, on the server. RATE_LINKED products follow
 * the live gold rate:  net weight × rate + wastage% + making + stones + other, then tax.
 * FIXED products use the admin's offer price (or MRP). Promotions (offers with a
 * discount) are applied last and never below zero.
 */
@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(private readonly prisma: PrismaService) {}

  async currentRates(tenantId: string, db: Db = this.prisma): Promise<Partial<Record<GoldPurity, D>>> {
    const rows = await db.$queryRaw<{ purity: GoldPurity; rate: Prisma.Decimal }[]>`
      SELECT DISTINCT ON (purity) purity, rate_per_gram AS rate
        FROM gold_rates
       WHERE tenant_id = ${tenantId}::uuid AND effective_from <= now()
       ORDER BY purity, effective_from DESC, created_at DESC`;
    return Object.fromEntries(rows.map((r) => [r.purity, D(r.rate)]));
  }

  /** Selling price (before promotions) and its breakdown. */
  basePrice(p: PricedFields, rates: Partial<Record<GoldPurity, D>>): { price: D; goldRate: D | null; breakdown: PriceBreakdown } {
    const making = D(p.makingCharges);
    const stones = D(p.stoneCharges);
    const other = D(p.otherCharges);
    const taxPercent = D(p.taxPercent);
    const purity = purityToRate(p.purity);
    const rate = p.metal === 'GOLD' && purity ? rates[purity] ?? null : null;

    if (p.pricingMode === 'RATE_LINKED' && rate && p.netWeight) {
      const metalValue = money(D(p.netWeight).mul(rate));
      const wastage = money(metalValue.mul(p.wastagePercent).div(100));
      const subtotal = metalValue.plus(wastage).plus(making).plus(stones).plus(other);
      const tax = money(subtotal.mul(taxPercent).div(100));
      // Jewellery is sold in whole rupees
      const price = subtotal.plus(tax).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
      return {
        price,
        goldRate: rate,
        breakdown: { mode: 'RATE_LINKED', goldRate: rate.toFixed(2), metalValue: metalValue.toFixed(2), wastage: wastage.toFixed(2), making: making.toFixed(2), stones: stones.toFixed(2), other: other.toFixed(2), tax: tax.toFixed(2), taxPercent: taxPercent.toFixed(2) },
      };
    }
    const price = money(p.offerPrice ?? p.mrp ?? ZERO);
    return {
      price,
      goldRate: rate,
      breakdown: { mode: 'FIXED', goldRate: rate?.toFixed(2) ?? null, metalValue: null, wastage: null, making: making.toFixed(2), stones: stones.toFixed(2), other: other.toFixed(2), tax: null, taxPercent: taxPercent.toFixed(2) },
    };
  }

  /** Active promotions with a discount (the checkout re-reads these inside its transaction). */
  liveOffers(tenantId: string, db: Db = this.prisma): Promise<LiveOffer[]> {
    const now = new Date();
    return db.offer.findMany({
      where: { tenantId, deletedAt: null, status: 'ACTIVE', discountType: { not: 'NONE' }, validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] },
      select: { id: true, title: true, discountType: true, discountValue: true, applicableCategoryIds: true, applicableProductIds: true },
    });
  }

  /** Best (largest) discount among the offers that target this product or its category. */
  bestOffer(product: { id: string; categoryId: string | null; subcategoryId: string | null }, unitPrice: D, offers: LiveOffer[]) {
    let best: { offer: LiveOffer; discount: D } | null = null;
    for (const o of offers) {
      const targeted =
        o.applicableProductIds.includes(product.id) ||
        (!!product.categoryId && o.applicableCategoryIds.includes(product.categoryId)) ||
        (!!product.subcategoryId && o.applicableCategoryIds.includes(product.subcategoryId));
      if (!targeted) continue;
      const raw = o.discountType === 'PERCENT' ? unitPrice.mul(o.discountValue).div(100) : D(o.discountValue);
      // Jewellery is priced in whole rupees, so discounts are too
      const discount = Prisma.Decimal.min(raw, unitPrice).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);
      if (!best || discount.gt(best.discount)) best = { offer: o, discount };
    }
    return best;
  }

  /** Full customer-facing price for a product (optionally a variant). */
  quote(
    product: PricedFields & { id: string; categoryId: string | null; subcategoryId: string | null },
    rates: Partial<Record<GoldPurity, D>>,
    offers: LiveOffer[],
    variant?: { priceAdjustment: Prisma.Decimal } | null,
  ): ProductPrice {
    const base = this.basePrice(product, rates);
    const price = Prisma.Decimal.max(base.price.plus(variant?.priceAdjustment ?? 0), 0);
    const best = this.bestOffer(product, price, offers);
    const discount = best?.discount ?? ZERO;
    const mrp = product.pricingMode === 'FIXED' && product.mrp && D(product.mrp).gt(price) ? money(product.mrp).toFixed(2) : null;
    return {
      mrp,
      price: price.toFixed(2),
      discount: discount.toFixed(2),
      finalPrice: price.minus(discount).toFixed(2),
      offer: best ? { id: best.offer.id, title: best.offer.title } : null,
      breakdown: base.breakdown,
    };
  }

  /** Stored selling price used for sorting / filtering the catalogue. */
  async storedPrice(tenantId: string, p: PricedFields, db: Db = this.prisma) {
    const { price, goldRate } = this.basePrice(p, await this.currentRates(tenantId, db));
    return { finalPrice: price, goldRate: p.pricingMode === 'RATE_LINKED' ? goldRate : null };
  }

  /** Called after the gold rate changes: refresh the stored price of every rate-linked product. */
  async repriceTenant(tenantId: string) {
    const rates = await this.currentRates(tenantId);
    const products = await this.prisma.product.findMany({ where: { tenantId, pricingMode: 'RATE_LINKED', deletedAt: null } });
    let changed = 0;
    for (const p of products) {
      const { price, goldRate } = this.basePrice(p, rates);
      if (!price.eq(p.finalPrice) || !goldRate?.eq(p.goldRate ?? -1)) {
        await this.prisma.product.update({ where: { id: p.id }, data: { finalPrice: price, goldRate } });
        changed++;
      }
    }
    if (changed) this.logger.log(`Repriced ${changed} rate-linked product(s) for tenant ${tenantId}`);
    return changed;
  }
}
