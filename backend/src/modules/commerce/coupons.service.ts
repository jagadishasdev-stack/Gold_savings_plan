import { Injectable } from '@nestjs/common';
import { Coupon, Prisma } from '@prisma/client';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { money, ZERO } from '../../common/utils/money';
import { Db, PrismaService, Tx } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { CouponDto } from './shop.dto';

export const normaliseCode = (code: string) => code.trim().toUpperCase();
const invalid = (message: string) => AppException.unprocessable('COUPON_INVALID', message);

/** Checkout coupon codes. Validation and discount maths live here so preview and checkout always agree. */
@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /**
   * Validates a code for this customer and order value (after automatic offers) and returns the discount.
   * Inside checkout pass `lock: true` so concurrent orders cannot exceed the usage limits.
   */
  async evaluate(db: Db, actor: CustomerActor, code: string, orderValue: Prisma.Decimal, lock = false) {
    const normalised = normaliseCode(code);
    if (lock) await (db as Tx).$queryRaw`SELECT id FROM coupons WHERE tenant_id = ${actor.tenantId}::uuid AND code = ${normalised} FOR UPDATE`;
    const coupon = await db.coupon.findUnique({ where: { tenantId_code: { tenantId: actor.tenantId, code: normalised } } });
    const now = new Date();
    if (!coupon || !coupon.active || coupon.validFrom > now || (coupon.validTo && coupon.validTo < now)) throw invalid('This coupon code is not valid');
    if (orderValue.lt(coupon.minOrderValue)) throw invalid(`This coupon needs an order of at least ₹${coupon.minOrderValue.toFixed(0)}`);
    // Cancelled orders free their use of the coupon.
    const used = { couponId: coupon.id, status: { not: 'CANCELLED' as const } };
    const [total, mine] = await Promise.all([
      coupon.usageLimit ? db.order.count({ where: used }) : Promise.resolve(0),
      db.order.count({ where: { ...used, customerId: actor.id } }),
    ]);
    if (coupon.usageLimit && total >= coupon.usageLimit) throw invalid('This coupon has been fully used');
    if (mine >= coupon.perCustomerLimit) throw invalid('You have already used this coupon');
    return { coupon, discount: this.discount(coupon, orderValue) };
  }

  /** Whole-rupee discount, capped by the coupon maximum and never more than the order value. */
  discount(coupon: Pick<Coupon, 'discountType' | 'discountValue' | 'maxDiscount'>, orderValue: Prisma.Decimal) {
    let d = coupon.discountType === 'PERCENT' ? orderValue.mul(coupon.discountValue).div(100) : new Prisma.Decimal(coupon.discountValue);
    if (coupon.maxDiscount) d = Prisma.Decimal.min(d, coupon.maxDiscount);
    return money(Prisma.Decimal.max(Prisma.Decimal.min(d, orderValue), ZERO).toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP));
  }

  // ─── Admin ───────────────────────────────────────────────────────────────

  async list(actor: StaffActor) {
    const coupons = await this.prisma.coupon.findMany({ where: { tenantId: actor.tenantId }, orderBy: [{ active: 'desc' }, { createdAt: 'desc' }] });
    const usage = await this.prisma.order.groupBy({ by: ['couponId'], where: { couponId: { in: coupons.map((c) => c.id) }, status: { not: 'CANCELLED' } }, _count: { _all: true }, _sum: { couponDiscount: true } });
    return coupons.map((c) => {
      const u = usage.find((x) => x.couponId === c.id);
      return { ...c, used: u?._count._all ?? 0, discountGiven: u?._sum.couponDiscount ?? ZERO };
    });
  }

  async save(actor: StaffActor, dto: CouponDto, id?: string) {
    if (dto.discountType === 'PERCENT' && Number(dto.discountValue) > 100) throw new AppException('INVALID_DISCOUNT', 'A percentage discount cannot exceed 100');
    if (dto.validTo && new Date(dto.validTo) <= new Date(dto.validFrom)) throw new AppException('INVALID_DATES', 'The end date must follow the start date');
    const data = {
      code: normaliseCode(dto.code), description: dto.description.trim(), discountType: dto.discountType, discountValue: dto.discountValue,
      maxDiscount: dto.maxDiscount ?? null, minOrderValue: dto.minOrderValue ?? '0', usageLimit: dto.usageLimit ?? null, perCustomerLimit: dto.perCustomerLimit ?? 1,
      validFrom: new Date(dto.validFrom), validTo: dto.validTo ? new Date(dto.validTo) : null, active: dto.active,
    };
    return this.prisma.runInTransaction(async (tx) => {
      if (id && !(await tx.coupon.findFirst({ where: { id, tenantId: actor.tenantId } }))) throw AppException.notFound('Coupon');
      const clash = await tx.coupon.findUnique({ where: { tenantId_code: { tenantId: actor.tenantId, code: data.code } } });
      if (clash && clash.id !== id) throw AppException.conflict('COUPON_EXISTS', 'Another coupon already uses this code');
      const coupon = id ? await tx.coupon.update({ where: { id }, data }) : await tx.coupon.create({ data: { ...data, tenantId: actor.tenantId } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: id ? 'COUPON_UPDATED' : 'COUPON_CREATED', entityType: 'Coupon', entityId: coupon.id, newValue: coupon });
      return coupon;
    });
  }
}
