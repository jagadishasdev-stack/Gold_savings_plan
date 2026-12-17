import { Injectable, Logger } from '@nestjs/common';
import { GoldPurity, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit-logs/audit.service';
import { AppConfigService } from '../app-config/app-config.service';
import { businessToday, toDateOnly } from '../../common/utils/dates';
import { formatINR } from '../../common/utils/money';
import { CreateGoldRatesDto, GoldRateQueryDto } from './gold-rates.dto';

interface RateRow {
  id: string;
  purity: GoldPurity;
  ratePerGram: Prisma.Decimal;
  effectiveFrom: Date;
  source: string;
  createdAt: Date;
}

const PURITY_ORDER: GoldPurity[] = ['K24', 'K22', 'K18'];

/**
 * Gold rates are append-only (DB trigger enforced). "Current" is the latest
 * effective record per purity; a correction is a new record superseding the old.
 */
@Injectable()
export class GoldRatesService {
  private readonly logger = new Logger(GoldRatesService.name);

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly appConfig: AppConfigService) {}

  async current(tenantId: string) {
    const rows = await this.prisma.$queryRaw<RateRow[]>`
      SELECT DISTINCT ON (purity) id, purity, rate_per_gram AS "ratePerGram", effective_from AS "effectiveFrom", source, created_at AS "createdAt"
        FROM gold_rates
       WHERE tenant_id = ${tenantId}::uuid AND effective_from <= now()
       ORDER BY purity, effective_from DESC, created_at DESC`;
    const withChange = await Promise.all(
      rows.map(async (r) => {
        // Previous distinct effective rate (ignores corrections of the current one).
        const prev = await this.prisma.$queryRaw<{ ratePerGram: Prisma.Decimal }[]>`
          SELECT rate_per_gram AS "ratePerGram" FROM gold_rates
           WHERE tenant_id = ${tenantId}::uuid AND purity = ${r.purity}::"GoldPurity" AND effective_from < ${r.effectiveFrom}
           ORDER BY effective_from DESC, created_at DESC LIMIT 1`;
        const ratePerGram = new Prisma.Decimal(r.ratePerGram);
        const previous = prev[0] ? new Prisma.Decimal(prev[0].ratePerGram) : null;
        return {
          ...r,
          ratePerGram,
          previousRate: previous,
          change: previous ? ratePerGram.minus(previous) : null,
          changePercent: previous && !previous.isZero() ? ratePerGram.minus(previous).div(previous).mul(100).toDecimalPlaces(2) : null,
        };
      }),
    );
    withChange.sort((a, b) => PURITY_ORDER.indexOf(a.purity) - PURITY_ORDER.indexOf(b.purity));
    const lastUpdated = withChange.reduce<Date | null>((max, r) => (!max || r.createdAt > max ? r.createdAt : max), null);
    return { rates: withChange, lastUpdated };
  }

  async history(tenantId: string, q: GoldRateQueryDto, includeAuthor: boolean) {
    const where: Prisma.GoldRateWhereInput = {
      tenantId,
      ...(q.purity && { purity: q.purity }),
      ...((q.from || q.to) && { effectiveFrom: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) }) } }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.goldRate.findMany({
        where,
        include: {
          supersededBy: { select: { id: true } },
          ...(includeAuthor && { createdBy: { select: { id: true, name: true } } }),
        },
        orderBy: [{ effectiveFrom: q.order }, { createdAt: q.order }],
        ...skipTake(q),
      }),
      this.prisma.goldRate.count({ where }),
    ]);
    return paginate(items.map(({ supersededBy, ...r }) => ({ ...r, isSuperseded: !!supersededBy })), total, q);
  }

  async create(actor: StaffActor, dto: CreateGoldRatesDto) {
    const purities = dto.rates.map((r) => r.purity);
    if (new Set(purities).size !== purities.length) throw new AppException('DUPLICATE_PURITY', 'Each purity can only appear once');
    const effectiveFrom = dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date();
    if (effectiveFrom.getTime() > Date.now() + 7 * 86_400_000) throw new AppException('INVALID_EFFECTIVE_DATE', 'Rates cannot be scheduled more than 7 days ahead');
    const created = await this.prisma.runInTransaction(async (tx) => {
      const created = [];
      for (const r of dto.rates) {
        const rate = new Prisma.Decimal(r.ratePerGram);
        if (rate.lte(0)) throw new AppException('INVALID_RATE', 'Rate must be greater than zero');
        const row = await tx.goldRate.create({
          data: { tenantId: actor.tenantId, purity: r.purity, ratePerGram: rate, effectiveFrom, source: dto.source, createdById: actor.id },
        });
        await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'GOLD_RATE_UPDATED', entityType: 'GoldRate', entityId: row.id, newValue: row });
        created.push(row);
      }
      return created;
    });
    if (effectiveFrom.getTime() <= Date.now()) await this.notifyCustomers(actor.tenantId, created).catch((err) => this.logger.error({ err }, 'Gold rate notification failed'));
    return created;
  }

  /** In-app notice to customers who opted in to rate updates; at most one per customer per business day. */
  private async notifyCustomers(tenantId: string, rates: { purity: GoldPurity; ratePerGram: Prisma.Decimal }[]) {
    if (!(await this.appConfig.isEnabled(tenantId, 'GOLD_RATES'))) return 0;
    const day = toDateOnly(businessToday());
    const label = (p: GoldPurity) => `${p.replace('K', '')}K`;
    const body = `Today’s gold rates: ${[...rates].sort((a, b) => b.purity.localeCompare(a.purity)).map((r) => `${label(r.purity)} ${formatINR(r.ratePerGram)}/g`).join(' · ')}`;
    const customers = await this.prisma.customer.findMany({ where: { tenantId, status: 'ACTIVE', notificationPreference: { goldRateUpdates: true } }, select: { id: true } });
    const result = await this.prisma.notification.createMany({
      data: customers.map((c) => ({ tenantId, customerId: c.id, type: 'GOLD_RATE' as const, title: 'Gold rate update', body, dedupeKey: `gold-rate-${day}`, data: { link: '/gold-rates' } })),
      skipDuplicates: true,
    });
    return result.count;
  }

  async correct(actor: StaffActor, id: string, ratePerGram: string, source: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const original = await tx.goldRate.findFirst({ where: { id, tenantId: actor.tenantId }, include: { supersededBy: true } });
      if (!original) throw AppException.notFound('Gold rate');
      if (original.supersededBy) throw AppException.conflict('RATE_ALREADY_CORRECTED', 'This rate was already corrected. Correct the latest record instead.');
      const correction = await tx.goldRate.create({
        data: {
          tenantId: actor.tenantId, purity: original.purity, ratePerGram: new Prisma.Decimal(ratePerGram), effectiveFrom: original.effectiveFrom,
          source, supersedesId: original.id, createdById: actor.id,
        },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'GOLD_RATE_CORRECTED', entityType: 'GoldRate', entityId: correction.id,
        oldValue: { id: original.id, ratePerGram: original.ratePerGram }, newValue: { id: correction.id, ratePerGram: correction.ratePerGram, source },
      });
      return correction;
    });
  }
}
