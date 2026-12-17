import { Module } from '@nestjs/common';
import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationService } from './reconciliation.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({ controllers: [ReportsController, ReconciliationController], providers: [ReportsService, ReconciliationService], exports: [ReportsService] })
export class ReportsModule {}
