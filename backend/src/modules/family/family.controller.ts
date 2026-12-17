import { toCsv } from '../../common/utils/csv';
import { toXlsx } from '../../common/utils/xlsx';
import { AppException } from '../../common/errors/app.exception';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentActor, CustomerOnly, RequirePermissions, RawResponse } from '../../common/decorators/auth.decorators';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { RequireFeature } from '../app-config/feature.decorator';
import { AcceptInvitationDto, CreateFamilyDto, FamilyPlanDto, FamilyQuery, FamilyUpdateDto, GiftDto, InviteDto, RedemptionReviewDto, RewardRuleDto, RewardStatusDto, FamilyStatusDto, FamilyEntriesQuery, FamilyExportQuery, FamilyAdminListQuery, RespondInvitationDto, MemberRoleDto } from './family.dto';
import { FamilyAdminService } from './family-admin.service';
import { FamilyService } from './family.service';
import { FamilyRewardsService } from './family-rewards.service';
import { FamilyRedemptionsService } from './family-redemptions.service';
import { FamilyReportsService } from './family-reports.service';

@ApiTags('Family savings')
@Controller('family') @CustomerOnly() @RequireFeature('FAMILY_SAVINGS')
export class FamilyController {
  constructor(private readonly families:FamilyService,private readonly redemptions:FamilyRedemptionsService){}
  @Get('rewards') @RequireFeature('REWARDS') async rewards(@CurrentActor() a:CustomerActor,@Query() q:FamilyQuery){if(!await this.families.config.isEnabled(a.tenantId,'FAMILY_SAVINGS',a.branchId))throw AppException.forbidden('Family savings is disabled');return this.families.customerRewards(a,q);}
  @Get('plans') plans(@CurrentActor() a:CustomerActor){return this.families.plans(a);}
  @Get() list(@CurrentActor() a:CustomerActor,@Query() q:FamilyQuery){return this.families.list(a,q);}
  @Post() create(@CurrentActor() a:CustomerActor,@Body() d:CreateFamilyDto){return this.families.create(a,d);}
  @Get('invitations/pending') pending(@CurrentActor() a:CustomerActor){return this.families.pendingInvitations(a);}
  @Post('invitations/:invitationId/respond') respond(@CurrentActor() a:CustomerActor,@Param('invitationId',ParseUUIDPipe) invitationId:string,@Body() d:RespondInvitationDto){return this.families.respond(a,invitationId,d.action);}
  @Post('invitation') invitation(@CurrentActor() a:CustomerActor,@Body() d:AcceptInvitationDto){return this.families.invitation(a,d);}
  @Get(':id/contributions') contributions(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Query() q:FamilyEntriesQuery){return this.families.entries(a,id,'contributions',q);}
  @Get(':id/ledger') ledger(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Query() q:FamilyEntriesQuery){return this.families.entries(a,id,'ledger',q);}
  @Get(':id') detail(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string){return this.families.detail(a,id);}
  @Patch(':id') rename(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:FamilyUpdateDto){return this.families.rename(a,id,d.name);}
  @Post(':id/invitations') invite(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:InviteDto){return this.families.invite(a,id,d.mobile);}
  @Get(':id/invitations') invitations(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string){return this.families.invitations(a,id);}
  @Post(':id/invitations/:invitationId/revoke') revoke(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('invitationId',ParseUUIDPipe) invitationId:string){return this.families.revoke(a,id,invitationId);}
  @Post(':id/members/:memberId/role') @HttpCode(200) setRole(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('memberId',ParseUUIDPipe) memberId:string,@Body() d:MemberRoleDto){return this.families.setRole(a,id,memberId,d.role);}
  @Post(':id/members/:memberId/remove') remove(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('memberId',ParseUUIDPipe) memberId:string){return this.families.remove(a,id,memberId);}
  @Post(':id/redemptions') redeem(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string){return this.redemptions.request(a,id);}
  @Post(':id/redemptions/:redemptionId/consent') consent(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('redemptionId',ParseUUIDPipe) redemptionId:string){return this.redemptions.consent(a,id,redemptionId);}
}

@ApiTags('Family administration')
@Controller('admin/family')
export class AdminFamilyController {
  constructor(private readonly families:FamilyService,private readonly rewards:FamilyRewardsService,private readonly redemptions:FamilyRedemptionsService,private readonly reports:FamilyReportsService,private readonly admin:FamilyAdminService){}
  @Get('plans') @RequirePermissions('family.read') plans(@CurrentActor() a:StaffActor){return this.families.plans(a);}
  @Post('plans') @RequirePermissions('family.configure') createPlan(@CurrentActor() a:StaffActor,@Body() d:FamilyPlanDto){return this.families.savePlan(a,d);}
  @Patch('plans/:id') @RequirePermissions('family.configure') updatePlan(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:FamilyPlanDto){return this.families.savePlan(a,d,id);}
  @Get('gifts') @RequirePermissions('family.read') gifts(@CurrentActor() a:StaffActor){return this.rewards.gifts(a);}
  @Post('gifts') @RequirePermissions('family.configure') createGift(@CurrentActor() a:StaffActor,@Body() d:GiftDto){return this.rewards.saveGift(a,d);}
  @Patch('gifts/:id') @RequirePermissions('family.configure') updateGift(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:GiftDto){return this.rewards.saveGift(a,d,id);}
  @Get('rules') @RequirePermissions('family.read') rules(@CurrentActor() a:StaffActor){return this.rewards.rules(a);}
  @Post('rules') @RequirePermissions('family.configure') createRule(@CurrentActor() a:StaffActor,@Body() d:RewardRuleDto){return this.rewards.saveRule(a,d);}
  @Patch('rules/:id') @RequirePermissions('family.configure') updateRule(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:RewardRuleDto){return this.rewards.saveRule(a,d,id);}
  @Get('export') @RawResponse() @RequirePermissions('family.read','reports.export','ledger.read') async export(@CurrentActor() a:StaffActor,@Query() q:FamilyExportQuery){
    const page=await this.reports.reconciliation(a,q);const headers=['Family ID','Family name','Verified captures','Contributions','Refunds','Ledger','Cached balance','Matches','Needs attention'];const rows=page.items.map(g=>[g.code,g.name,g.paymentTotal,g.contributionTotal,g.refundTotal,g.ledgerTotal,g.cachedBalance,g.matches,g.requiresAttention]);
    const buffer=q.format==='xlsx'?toXlsx('Family reconciliation',headers,rows):Buffer.from(toCsv(headers,rows));return new StreamableFile(buffer,{type:q.format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8',disposition:`attachment; filename="family-reconciliation-page-${q.page}.${q.format}"`});
  }
  @Get('reports') @RequirePermissions('family.read','reports.read') report(@CurrentActor() a:StaffActor,@Query() q:FamilyQuery){return this.reports.report(a,q);}
  @Get('reconciliation') @RequirePermissions('family.read','ledger.read') reconcile(@CurrentActor() a:StaffActor,@Query() q:FamilyQuery){return this.reports.reconciliation(a,q);}
  @Get('rewards') @RequirePermissions('family.read') rewardList(@CurrentActor() a:StaffActor,@Query() q:FamilyAdminListQuery){return this.admin.rewards(a,q);}
  @Get('redemptions') @RequirePermissions('family.read') redemptionList(@CurrentActor() a:StaffActor,@Query() q:FamilyAdminListQuery){return this.admin.redemptions(a,q);}
  @Get('contributions') @RequirePermissions('family.read','payments.read') contributionList(@CurrentActor() a:StaffActor,@Query() q:FamilyAdminListQuery){return this.admin.contributions(a,q);}
  @Get(':id/audit') @RequirePermissions('family.read','audit_logs.read') audit(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string){return this.admin.audit(a,id);}
  @Get(':id/notifications') @RequirePermissions('family.read') notifications(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string){return this.admin.notifications(a,id);}
  @Get() @RequirePermissions('family.read') list(@CurrentActor() a:StaffActor,@Query() q:FamilyQuery){return this.families.list(a,q);}
  @Get(':id/contributions') @RequirePermissions('family.read') contributions(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Query() q:FamilyEntriesQuery){return this.families.entries(a,id,'contributions',q);}
  @Get(':id/ledger') @RequirePermissions('family.read') ledger(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Query() q:FamilyEntriesQuery){return this.families.entries(a,id,'ledger',q);}
  @Post(':id/status') @RequirePermissions('family.configure') status(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:FamilyStatusDto){return this.families.status(a,id,d);}
  @Get(':id') @RequirePermissions('family.read') detail(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string){return this.families.detail(a,id);}
  @Post(':id/rewards/:rewardId') @RequirePermissions('family.fulfill') reward(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Param('rewardId',ParseUUIDPipe) rewardId:string,@Body() d:RewardStatusDto){return this.rewards.transition(a,id,rewardId,d);}
  @Post(':id/redemptions/:redemptionId') @RequirePermissions('family.redeem') redeem(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Param('redemptionId',ParseUUIDPipe) redemptionId:string,@Body() d:RedemptionReviewDto){return this.redemptions.review(a,id,redemptionId,d);}
}
