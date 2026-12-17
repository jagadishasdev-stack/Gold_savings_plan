import { Module } from '@nestjs/common';
import { ReportsModule } from '../reports/reports.module';
import { AdminController } from './admin.controller';
import { AlertsService } from './alerts.service';
import { BusinessReportService } from './business-report.service';
import { CampaignsService } from './campaigns.service';
import { DailySnapshotService } from './daily-snapshot.service';
import { ExportsService } from './exports.service';
import { SearchService } from './search.service';

/** Admin control centre: global search, alerts, business reports, background exports and notification campaigns. */
@Module({
  imports: [ReportsModule],
  controllers: [AdminController],
  providers: [SearchService, AlertsService, BusinessReportService, ExportsService, CampaignsService, DailySnapshotService],
  exports: [CampaignsService, ExportsService],
})
export class AdminModule {}
