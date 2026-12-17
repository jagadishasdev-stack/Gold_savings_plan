import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ExportFormat, Prisma, ReportExport } from '@prisma/client';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { toCsv } from '../../common/utils/csv';
import { formatDisplayDateTime, toDateOnly } from '../../common/utils/dates';
import { toXlsx } from '../../common/utils/xlsx';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { REPORT_TYPES } from '../reports/report.dto';
import { ReportsService } from '../reports/reports.service';
import { BusinessReportService, Period } from './business-report.service';
import { summaryPdf, tablePdf } from './report-pdf';

/** Private (not web-served) folder for generated files; downloads go through an authorised endpoint. */
export const EXPORT_ROOT = join(process.cwd(), 'storage', 'exports');
const KEEP_DAYS = 7;
export const EXPORT_TYPES = [...REPORT_TYPES, 'daily-summary', 'period-daily', 'period-weekly', 'period-monthly', 'period-yearly'] as const;
const MONEY_LABELS = new Set(['Installments due (amount)', 'Total collection', 'Refunded amount', 'Net collection', 'Ecommerce sales']);

export interface ExportParams {
  from?: string;
  to?: string;
  branchId?: string;
  schemeId?: string;
  status?: string;
  method?: string;
  search?: string;
}

/**
 * Background report exports. A request is queued and processed by a worker tick,
 * so large files never block the browser or an HTTP request. Files expire after a week.
 */
@Injectable()
export class ExportsService {
  private readonly logger = new Logger(ExportsService.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly reports: ReportsService,
    private readonly business: BusinessReportService,
    private readonly audit: AuditService,
  ) {}

  async request(actor: StaffActor, reportType: string, format: ExportFormat, params: ExportParams) {
    if (!(EXPORT_TYPES as readonly string[]).includes(reportType)) throw AppException.notFound('Report');
    const pending = await this.prisma.reportExport.count({ where: { requestedById: actor.id, status: { in: ['QUEUED', 'PROCESSING'] } } });
    if (pending >= 5) throw AppException.unprocessable('TOO_MANY_EXPORTS', 'You already have 5 exports in progress. Please wait for them to finish.');
    // Branch staff can only export their branch.
    const safe = { ...params, ...(actor.branchId && { branchId: actor.branchId }) };
    const job = await this.prisma.reportExport.create({ data: { tenantId: actor.tenantId, requestedById: actor.id, reportType, format, params: safe as Prisma.InputJsonValue } });
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'REPORT_EXPORT_REQUESTED', entityType: 'ReportExport', entityId: job.id, newValue: { reportType, format, params: safe } });
    setImmediate(() => void this.tick());
    return job;
  }

  async list(actor: StaffActor, q: { page: number; limit: number }) {
    const where: Prisma.ReportExportWhereInput = { tenantId: actor.tenantId, requestedById: actor.id };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.reportExport.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.reportExport.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async file(actor: StaffActor, id: string) {
    const job = await this.prisma.reportExport.findFirst({ where: { id, tenantId: actor.tenantId, requestedById: actor.id } });
    if (!job) throw AppException.notFound('Export');
    if (job.status !== 'COMPLETED' || !job.fileName) throw AppException.unprocessable('EXPORT_NOT_READY', 'This export is not ready yet');
    const path = join(EXPORT_ROOT, job.tenantId, `${job.id}.${job.format.toLowerCase()}`);
    const data = await fs.readFile(path).catch(() => {
      throw AppException.notFound('Export file');
    });
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'REPORT_EXPORTED', entityType: 'ReportExport', entityId: id, newValue: { reportType: job.reportType, format: job.format } });
    const type = { CSV: 'text/csv; charset=utf-8', XLSX: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', PDF: 'application/pdf' }[job.format];
    return { data, type, fileName: job.fileName };
  }

  // ─── Worker ──────────────────────────────────────────────────────────────

  @Interval('report-exports', 10_000)
  async tick() {
    if (this.running || process.env.NODE_ENV === 'test') return;
    this.running = true;
    try {
      // A job left PROCESSING by a crashed instance is retried.
      await this.prisma.reportExport.updateMany({ where: { status: 'PROCESSING', startedAt: { lt: new Date(Date.now() - 15 * 60_000) } }, data: { status: 'QUEUED' } });
      for (;;) {
        // Claim one job atomically so several API instances never process the same export.
        const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
          UPDATE report_exports SET status = 'PROCESSING', started_at = now()
           WHERE id = (SELECT id FROM report_exports WHERE status = 'QUEUED' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING id`;
        if (!claimed[0]) break;
        await this.process(claimed[0].id);
      }
    } finally {
      this.running = false;
    }
  }

  /** Runs one export. Public for tests. */
  async process(id: string) {
    const job = await this.prisma.reportExport.findUniqueOrThrow({ where: { id } });
    try {
      const actor = await this.actorFor(job);
      const { buffer, rows, name } = await this.render(job, actor);
      const dir = join(EXPORT_ROOT, job.tenantId);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(join(dir, `${job.id}.${job.format.toLowerCase()}`), buffer);
      await this.prisma.reportExport.update({ where: { id }, data: { status: 'COMPLETED', completedAt: new Date(), rowCount: rows, fileName: `${name}.${job.format.toLowerCase()}` } });
    } catch (e) {
      this.logger.error({ msg: 'Export failed', id, error: (e as Error).message });
      await this.prisma.reportExport.update({ where: { id }, data: { status: 'FAILED', completedAt: new Date(), error: ((e as Error).message ?? 'Export failed').slice(0, 500) } });
    }
  }

  /** Rebuilds the requester's current permissions and branch scope. */
  private async actorFor(job: ReportExport): Promise<StaffActor> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: job.requestedById },
      include: { userRoles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    const permissions = [...new Set(user.userRoles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)))];
    if (user.status !== 'ACTIVE' || !permissions.includes('reports.export')) throw new Error('The requesting user can no longer export reports');
    return { type: 'staff', id: user.id, tenantId: job.tenantId, homeTenantId: user.tenantId, branchId: user.branchId, name: user.name, roles: user.userRoles.map((r) => r.role.code), permissions };
  }

  private async render(job: ReportExport, actor: StaffActor): Promise<{ buffer: Buffer; rows: number; name: string }> {
    const p = job.params as ExportParams;
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: job.tenantId }, select: { name: true } });
    const generated = formatDisplayDateTime(new Date());
    const range = p.from || p.to ? `${p.from ?? '…'} to ${p.to ?? p.from ?? '…'}` : 'All dates';
    const stamp = toDateOnly(new Date());

    let title: string;
    let headers: string[];
    let rows: unknown[][];
    let summary: [string, string | number][] | null = null;

    if (job.reportType === 'daily-summary') {
      const s = await this.business.summary(actor, { ...p, method: p.method as never });
      summary = this.business.summaryRows(s);
      title = 'Daily business summary';
      headers = ['Metric', 'Value'];
      rows = summary;
    } else if (job.reportType.startsWith('period-')) {
      const period = job.reportType.slice(7) as Period;
      const r = await this.business.periodic(actor, period, { ...p, method: p.method as never });
      title = `${period[0].toUpperCase()}${period.slice(1)} report`;
      headers = ['Period', 'Payments', 'Collection', 'Failed payments', 'New customers', 'Enrollments', 'Orders', 'Order value', 'Redemptions', 'Redemption value', 'Family contributions', 'Family collection', 'Family groups created'];
      rows = r.rows.map((x) => [x.period, x.collections.count, x.collections.amount, x.failedPayments, x.newCustomers, x.enrollments, x.orders.count, x.orders.amount, x.redemptions.count, x.redemptions.amount, x.familyCollections.count, x.familyCollections.amount, x.familyGroups]);
      rows.push(['Total', r.totals.collections.count, r.totals.collections.amount, r.totals.failedPayments, r.totals.newCustomers, r.totals.enrollments, r.totals.orders.count, r.totals.orders.amount, r.totals.redemptions.count, r.totals.redemptions.amount, r.totals.familyCollections.count, r.totals.familyCollections.amount, r.totals.familyGroups]);
    } else {
      const t = await this.reports.table(actor, job.reportType, { page: 1, limit: 100, order: 'desc', ...p } as never);
      title = t.title;
      headers = t.headers;
      rows = t.rows;
    }

    const name = `${job.reportType}-${stamp}`;
    let buffer: Buffer;
    if (job.format === 'CSV') buffer = Buffer.from(`﻿${toCsv(headers, rows)}`, 'utf8');
    else if (job.format === 'XLSX') buffer = toXlsx(title, headers, rows);
    else if (summary) buffer = await summaryPdf({ store: tenant.name, title, subtitle: range, rows: summary, moneyLabels: MONEY_LABELS, generated });
    else buffer = await tablePdf({ store: tenant.name, title, subtitle: `${range} · ${rows.length} rows`, headers, rows, generated });
    return { buffer, rows: rows.length, name };
  }

  /** Housekeeping: remove export files after a week. */
  @Interval('report-exports-cleanup', 6 * 3_600_000)
  async cleanup() {
    const old = await this.prisma.reportExport.findMany({ where: { status: 'COMPLETED', completedAt: { lt: new Date(Date.now() - KEEP_DAYS * 86_400_000) } }, take: 500 });
    for (const job of old) {
      await fs.rm(join(EXPORT_ROOT, job.tenantId, `${job.id}.${job.format.toLowerCase()}`), { force: true });
      await this.prisma.reportExport.update({ where: { id: job.id }, data: { status: 'FAILED', error: 'Expired — request the export again' } });
    }
  }
}
