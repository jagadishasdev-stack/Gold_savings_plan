import { Module } from '@nestjs/common';
import { FamilyService } from './family.service';
import { FamilyRewardsService } from './family-rewards.service';
import { FamilyRedemptionsService } from './family-redemptions.service';
import { FamilyReportsService } from './family-reports.service';
import { FamilyAdminService } from './family-admin.service';
import { FamilyController, AdminFamilyController } from './family.controller';
@Module({controllers:[FamilyController,AdminFamilyController],providers:[FamilyService,FamilyRewardsService,FamilyRedemptionsService,FamilyReportsService,FamilyAdminService],exports:[FamilyService,FamilyRewardsService]})
export class FamilyModule {}
