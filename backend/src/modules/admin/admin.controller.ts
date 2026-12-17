import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsDateString, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { ExportFormat, NotificationType, PaymentMethod } from '@prisma/client';
import { CurrentActor, RawResponse, RequirePermissions, ResponseMessage, StaffOnly } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { toCsv } from '../../common/utils/csv';
import { formatDisplayDateTime } from '../../common/utils/dates';
import { toXlsx } from '../../common/utils/xlsx';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AlertsService } from './alerts.service';
import { BusinessReportService, DailySummary, Period } from './business-report.service';
import { DailySnapshotService } from './daily-snapshot.service';
import { CampaignsService, TargetKind } from './campaigns.service';
import { EXPORT_TYPES, ExportsService } from './exports.service';
import { summaryPdf } from './report-pdf';
import { SearchService } from './search.service';

class SearchDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) q: string;
}

class RangeDto {
  @ApiPropertyOptional({ enum: ['today', 'yesterday', '7d', '30d'] }) @IsOptional() @IsIn(['today', 'yesterday', '7d', '30d']) range: 'today' | 'yesterday' | '7d' | '30d' = '7d';
}

class BusinessReportQueryDto {
  @ApiPropertyOptional({ example: '2026-09-30' }) @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
}

class DailyExportQueryDto extends BusinessReportQueryDto {
  @ApiProperty({ enum: ['csv', 'xlsx', 'pdf'] }) @IsIn(['csv', 'xlsx', 'pdf']) format: 'csv' | 'xlsx' | 'pdf';
}

class SnapshotListDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

class SnapshotDayDto {
  @ApiProperty({ example: '2026-09-30' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) @IsDateString() day: string;
}

class SnapshotExportDto {
  @ApiProperty({ enum: ['csv', 'xlsx', 'pdf'] }) @IsIn(['csv', 'xlsx', 'pdf']) format: 'csv' | 'xlsx' | 'pdf';
}

class ExportRequestDto {
  @ApiProperty({ enum: EXPORT_TYPES }) @IsIn(EXPORT_TYPES as unknown as string[]) reportType: string;
  @ApiProperty({ enum: ExportFormat }) @IsEnum(ExportFormat) format: ExportFormat;
  @ApiPropertyOptional() @IsOptional() @IsObject() params?: Record<string, string>;
}

class TargetDto {
  @ApiProperty({ enum: ['ALL', 'SELECTED', 'BRANCH', 'SCHEME', 'OVERDUE', 'UPCOMING'] }) @IsIn(['ALL', 'SELECTED', 'BRANCH', 'SCHEME', 'OVERDUE', 'UPCOMING']) kind: TargetKind;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) customerIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional({ description: 'UPCOMING: due within N days' }) @IsOptional() @IsInt() @Min(0) @Max(30) days?: number;
}

const CAMPAIGN_TYPES: NotificationType[] = ['ANNOUNCEMENT', 'OFFER', 'SCHEME_UPDATE', 'PAYMENT_REMINDER'];

class CampaignDto {
  @ApiProperty({ enum: CAMPAIGN_TYPES }) @IsIn(CAMPAIGN_TYPES) type: NotificationType;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(160) title: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(1000) body: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^(https?:\/\/|\/)[^\s]{1,499}$/) imageUrl?: string;
  @ApiPropertyOptional({ example: '/shop' }) @IsOptional() @Matches(/^\/[^\s]{0,299}$/, { message: 'Deep link must be an app path such as /shop or /savings' }) deepLink?: string;
  @ApiProperty({ type: TargetDto }) @ValidateNested() @Type(() => TargetDto) target: TargetDto;
  @ApiPropertyOptional({ description: 'Send later (ISO time). Omit to send now.' }) @IsOptional() @IsDateString() scheduledAt?: string;
}

class CampaignPreviewDto {
  @ApiProperty({ enum: CAMPAIGN_TYPES }) @IsIn(CAMPAIGN_TYPES) type: NotificationType;
  @ApiProperty({ type: TargetDto }) @ValidateNested() @Type(() => TargetDto) target: TargetDto;
}

@ApiTags('Admin · control centre')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(
    private readonly search: SearchService,
    private readonly alerts: AlertsService,
    private readonly business: BusinessReportService,
    private readonly exportsSvc: ExportsService,
    private readonly campaigns: CampaignsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly snapshotsService: DailySnapshotService,
  ) {}

  @Get('search')
  @StaffOnly()
  @ApiOperation({ summary: 'Global search: customers, mobile, customer ID, enrollments, payments / transaction IDs, orders, product SKU' })
  globalSearch(@CurrentActor() actor: StaffActor, @Query() q: SearchDto) {
    return this.search.search(actor, q.q);
  }

  @Get('alerts')
  @StaffOnly()
  @ApiOperation({ summary: 'Admin notification centre (derived live; only alerts the user can act on)' })
  alertList(@CurrentActor() actor: StaffActor) {
    return this.alerts.alerts(actor);
  }

  // ─── Dashboard ───────────────────────────────────────────────────────────

  @Get('dashboard/overview')
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @ApiOperation({ summary: 'Live control-room numbers (poll every 30 s)' })
  overview(@CurrentActor() actor: StaffActor) {
    return this.business.overview(actor);
  }

  @Get('dashboard/collections')
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  collections(@CurrentActor() actor: StaffActor, @Query() q: RangeDto) {
    return this.business.collectionSeries(actor, q.range);
  }

  // ─── Business reports ────────────────────────────────────────────────────

  @Get('business-reports/daily')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Daily business summary for a day or date range' })
  daily(@CurrentActor() actor: StaffActor, @Query() q: BusinessReportQueryDto) {
    return this.business.summary(actor, q);
  }

  @Get('business-reports/daily/export')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  @RawResponse()
  async dailyExport(@CurrentActor() actor: StaffActor, @Query() q: DailyExportQueryDto) {
    const s = await this.business.summary(actor, q);
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'REPORT_EXPORTED', entityType: 'Report', entityId: 'daily-summary', newValue: { ...q } });
    return this.renderSummary(actor, s, q.format, 'Daily business summary');
  }

  private async renderSummary(actor: StaffActor, s: DailySummary, format: 'csv' | 'xlsx' | 'pdf', title: string) {
    const rows = this.business.summaryRows(s);
    const name = `daily-report-${s.period.from}${s.period.to !== s.period.from ? `_${s.period.to}` : ''}`;
    if (format === 'csv') return new StreamableFile(Buffer.from(`\uFEFF${toCsv(['Metric', 'Value'], rows)}`, 'utf8'), { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${name}.csv"` });
    if (format === 'xlsx') return new StreamableFile(toXlsx('Daily summary', ['Metric', 'Value'], rows), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', disposition: `attachment; filename="${name}.xlsx"` });
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { name: true } });
    const pdf = await summaryPdf({
      store: tenant.name, title, subtitle: s.period.from === s.period.to ? s.period.from : `${s.period.from} to ${s.period.to}`, rows,
      moneyLabels: new Set(['Installments due (amount)', 'Individual collection', 'Family collection', 'Total collection', 'Refunded amount', 'Net collection', 'Ecommerce sales']), generated: formatDisplayDateTime(new Date()),
    });
    return new StreamableFile(pdf, { type: 'application/pdf', disposition: `attachment; filename="${name}.pdf"` });
  }

  // ─── Stored end-of-day snapshots ────────────────────────────────────────

  @Get('business-reports/snapshots')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Stored end-of-day summaries (immutable once generated)' })
  snapshots(@CurrentActor() actor: StaffActor, @Query() q: SnapshotListDto) {
    return this.snapshotsService.list(actor, q);
  }

  @Get('business-reports/snapshots/:day')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  snapshot(@CurrentActor() actor: StaffActor, @Param() p: SnapshotDayDto) {
    return this.snapshotsService.get(actor, p.day);
  }

  @Post('business-reports/snapshots/:day')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Store the snapshot for a completed day if it is missing; an existing snapshot is never replaced' })
  async generateSnapshot(@CurrentActor() actor: StaffActor, @Param() p: SnapshotDayDto) {
    const { snapshot, created } = await this.snapshotsService.generateFor(actor, p.day);
    if (created) await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'DAILY_REPORT_STORED', entityType: 'Report', entityId: p.day });
    return { reportDate: p.day, generatedAt: snapshot.generatedAt, created };
  }

  @Get('business-reports/snapshots/:day/export')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  @RawResponse()
  async snapshotExport(@CurrentActor() actor: StaffActor, @Param() p: SnapshotDayDto, @Query() q: SnapshotExportDto) {
    const { summary } = await this.snapshotsService.get(actor, p.day);
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'REPORT_EXPORTED', entityType: 'Report', entityId: `daily-snapshot-${p.day}`, newValue: { ...q } });
    return this.renderSummary(actor, summary, q.format, 'Daily business summary (stored)');
  }

  @Get('business-reports/period/:period')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiOperation({ summary: 'Compare collections, customers, enrollments, payments, orders and redemptions by day / week / month / year' })
  period(@CurrentActor() actor: StaffActor, @Param('period') period: string, @Query() q: BusinessReportQueryDto) {
    if (!['daily', 'weekly', 'monthly', 'yearly'].includes(period)) throw AppException.notFound('Report');
    return this.business.periodic(actor, period as Period, q);
  }

  // ─── Background exports ──────────────────────────────────────────────────

  @Post('exports')
  @HttpCode(202)
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  @ResponseMessage('Export queued. It will appear in your downloads when ready.')
  requestExport(@CurrentActor() actor: StaffActor, @Body() dto: ExportRequestDto) {
    const p = dto.params ?? {};
    const pick = (k: string, re: RegExp) => (typeof p[k] === 'string' && re.test(p[k]) ? p[k] : undefined);
    const uuid = /^[0-9a-f-]{36}$/i;
    return this.exportsSvc.request(actor, dto.reportType, dto.format, {
      from: pick('from', /^\d{4}-\d{2}-\d{2}/), to: pick('to', /^\d{4}-\d{2}-\d{2}/), branchId: pick('branchId', uuid), schemeId: pick('schemeId', uuid),
      status: pick('status', /^[A-Z_]{2,30}$/), method: pick('method', /^[A-Z_]{2,20}$/), search: pick('search', /^.{1,100}$/),
    });
  }

  @Get('exports')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  exportList(@CurrentActor() actor: StaffActor, @Query() q: PaginationQueryDto) {
    return this.exportsSvc.list(actor, q);
  }

  @Get('exports/:id/download')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  @RawResponse()
  async download(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    const f = await this.exportsSvc.file(actor, id);
    return new StreamableFile(f.data, { type: f.type, disposition: `attachment; filename="${f.fileName}"` });
  }

  // ─── Notification campaigns ──────────────────────────────────────────────

  @Post('notification-campaigns/preview')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_SEND)
  preview(@CurrentActor() actor: StaffActor, @Body() dto: CampaignPreviewDto) {
    return this.campaigns.preview(actor, dto.type, dto.target);
  }

  @Post('notification-campaigns')
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_SEND)
  @ResponseMessage('Notification scheduled')
  createCampaign(@CurrentActor() actor: StaffActor, @Body() dto: CampaignDto) {
    return this.campaigns.create(actor, dto);
  }

  @Get('notification-campaigns')
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_READ)
  campaignList(@CurrentActor() actor: StaffActor, @Query() q: PaginationQueryDto) {
    return this.campaigns.list(actor, q);
  }

  @Post('notification-campaigns/:id/cancel')
  @HttpCode(200)
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_SEND)
  @ResponseMessage('Campaign cancelled')
  cancelCampaign(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.campaigns.cancel(actor, id);
  }
}
