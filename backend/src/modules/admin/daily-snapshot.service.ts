import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { addDaysUTC, businessToday, toDateOnly } from '../../common/utils/dates';
import { PrismaService } from '../../prisma/prisma.service';
import { BusinessReportService, DailySummary } from './business-report.service';

/** Days the nightly job looks back to fill snapshots missed while the API was down. */
const BACKFILL_DAYS = 7;

/**
 * Immutable end-of-day business summaries. A snapshot is written once per tenant
 * and business day and never recalculated, so later corrections to historical
 * data (refunds, adjustments) do not silently change a report already issued.
 */
@Injectable()
export class DailySnapshotService {
  private readonly logger = new Logger(DailySnapshotService.name);
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly business: BusinessReportService) {}

  /** Snapshots are tenant-wide; branch-scoped staff use the live daily report instead. */
  private assertTenantWide(actor: StaffActor) {
    if (actor.branchId) throw AppException.forbidden('Stored daily reports cover every branch and need tenant-wide access');
  }

  /** Creates the snapshot unless one exists. Only completed business days can be snapshotted. */
  async generate(tenantId: string, day: string, generatedBy: string) {
    if (day >= toDateOnly(businessToday())) throw new AppException('DAY_NOT_CLOSED', 'Only completed business days can be stored');
    const reportDate = new Date(`${day}T00:00:00Z`);
    const existing = await this.prisma.dailyReportSnapshot.findUnique({ where: { tenantId_reportDate: { tenantId, reportDate } } });
    if (existing) return { snapshot: existing, created: false };
    const data = await this.business.summaryFor(tenantId, undefined, { from: day, to: day });
    try {
      const snapshot = await this.prisma.dailyReportSnapshot.create({ data: { tenantId, reportDate, generatedBy, data: data as unknown as Prisma.InputJsonValue } });
      return { snapshot, created: true };
    } catch (e) {
      // A concurrent run stored the same day first; keep the first snapshot.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { snapshot: await this.prisma.dailyReportSnapshot.findUniqueOrThrow({ where: { tenantId_reportDate: { tenantId, reportDate } } }), created: false };
      }
      throw e;
    }
  }

  @Cron('0 45 0 * * *', { timeZone: 'Asia/Kolkata' })
  async nightly() {
    if (this.running || process.env.NODE_ENV === 'test') return;
    this.running = true;
    try {
      const created = await this.backfill();
      this.logger.log({ job: 'daily-report-snapshots', created });
    } catch (err) {
      this.logger.error({ err }, 'Daily report snapshot job failed');
    } finally {
      this.running = false;
    }
  }

  /** Stores every missing completed day in the backfill window for every active tenant. */
  async backfill(days = BACKFILL_DAYS) {
    const today = businessToday();
    const tenants = await this.prisma.tenant.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
    let created = 0;
    for (const t of tenants) {
      for (let i = days; i >= 1; i--) {
        const day = toDateOnly(addDaysUTC(today, -i));
        try {
          if ((await this.generate(t.id, day, i === 1 ? 'system' : 'system-backfill')).created) created++;
        } catch (err) {
          this.logger.error({ err, tenantId: t.id, day }, 'Daily report snapshot failed');
        }
      }
    }
    return created;
  }

  async list(actor: StaffActor, q: { from?: string; to?: string; page: number; limit: number }) {
    this.assertTenantWide(actor);
    const where: Prisma.DailyReportSnapshotWhereInput = {
      tenantId: actor.tenantId,
      ...((q.from || q.to) && { reportDate: { ...(q.from && { gte: new Date(`${q.from.slice(0, 10)}T00:00:00Z`) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T00:00:00Z`) }) } }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.dailyReportSnapshot.findMany({ where, orderBy: { reportDate: 'desc' }, skip: (q.page - 1) * q.limit, take: q.limit }),
      this.prisma.dailyReportSnapshot.count({ where }),
    ]);
    const items = rows.map((r) => {
      const d = r.data as unknown as DailySummary;
      return {
        reportDate: toDateOnly(r.reportDate), generatedAt: r.generatedAt, generatedBy: r.generatedBy,
        totalCollection: d.totalCollection, netCollection: d.netCollection, newCustomers: d.newCustomers,
        familyCollection: d.familyCollection?.amount ?? '0.00', ecommerceSales: d.ecommerceSales,
      };
    });
    return { items, meta: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) } };
  }

  async get(actor: StaffActor, day: string) {
    this.assertTenantWide(actor);
    const row = await this.prisma.dailyReportSnapshot.findUnique({ where: { tenantId_reportDate: { tenantId: actor.tenantId, reportDate: new Date(`${day}T00:00:00Z`) } } });
    if (!row) throw AppException.notFound('Stored daily report');
    return { reportDate: day, generatedAt: row.generatedAt, generatedBy: row.generatedBy, summary: row.data as unknown as DailySummary };
  }

  async generateFor(actor: StaffActor, day: string) {
    this.assertTenantWide(actor);
    return this.generate(actor.tenantId, day, actor.id);
  }
}
