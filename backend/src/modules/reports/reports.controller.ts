import { Controller, Get, Param, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RawResponse, RequirePermissions } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { AuditService } from '../audit-logs/audit.service';
import { ReportQueryDto, REPORT_TYPES } from './report.dto';
import { ReportsService } from './reports.service';

@ApiTags('Admin dashboard & reports')
@ApiBearerAuth()
@Controller('admin')
export class ReportsController {
  constructor(private readonly reports: ReportsService, private readonly audit: AuditService) {}

  @Get('dashboard')
  @RequirePermissions(PERMISSIONS.DASHBOARD_VIEW)
  @ApiOperation({ summary: 'KPIs and chart series for the admin dashboard' })
  dashboard(@CurrentActor() actor: StaffActor) {
    return this.reports.dashboard(actor);
  }

  @Get('reports')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  types(@CurrentActor() actor: StaffActor) {
    return this.reports.available(actor);
  }

  @Get('reports/:type')
  @RequirePermissions(PERMISSIONS.REPORTS_READ)
  @ApiParam({ name: 'type', enum: REPORT_TYPES })
  run(@CurrentActor() actor: StaffActor, @Param('type') type: string, @Query() q: ReportQueryDto) {
    return this.reports.run(actor, type, q);
  }

  @Get('reports/:type/export')
  @RequirePermissions(PERMISSIONS.REPORTS_EXPORT)
  @RawResponse()
  @ApiParam({ name: 'type', enum: REPORT_TYPES })
  async export(@CurrentActor() actor: StaffActor, @Param('type') type: string, @Query() q: ReportQueryDto) {
    const { csv, filename } = await this.reports.exportCsv(actor, type, q);
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'REPORT_EXPORTED', entityType: 'Report', entityId: type, newValue: { from: q.from, to: q.to, branchId: q.branchId, schemeId: q.schemeId } });
    return new StreamableFile(Buffer.from(`﻿${csv}`, 'utf8'), { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${filename}"` });
  }
}
