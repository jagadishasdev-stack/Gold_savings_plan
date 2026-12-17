import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { formatDisplayDate } from '../../common/utils/dates';
import { FamilyService, lockFamily, rulesOf } from './family.service';
import { FamilyRewardsService } from './family-rewards.service';
import { RedemptionReviewDto } from './family.dto';

@Injectable()
export class FamilyRedemptionsService {
  private readonly logger=new Logger(FamilyRedemptionsService.name);
  constructor(private readonly families:FamilyService,private readonly rewards:FamilyRewardsService){}
  async request(actor:CustomerActor,id:string){
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);const group=await this.families.access(tx,actor,id,true);
      if(group.maturityDate>new Date()||!['ACTIVE','COMPLETED'].includes(group.status))throw AppException.conflict('NOT_MATURED','Family savings are not ready for redemption');
      if(await tx.familyRefund.count({where:{capture:{payment:{groupId:id}},status:{in:['REQUESTED']}}}))throw AppException.conflict('REFUND_PENDING','Wait for pending refunds to be reconciled');
      if(group.balance.lte(0))throw AppException.conflict('NO_BALANCE','No savings available for redemption');
      if(await tx.familyRedemption.count({where:{groupId:id,status:{in:['REQUESTED','APPROVED','COMPLETED']}}}))throw AppException.conflict('REDEMPTION_EXISTS','A redemption is already open or completed');
      const members=await tx.familyMember.findMany({where:{groupId:id,status:'ACTIVE'},select:{customerId:true}});
      const rules=rulesOf(group.rulesSnapshot);
      const eligible=members.map(m=>m.customerId);
      const required=rules.redemptionMode==='ALL_MEMBERS'?eligible.length:rules.redemptionMode==='CONFIGURABLE'?Math.ceil(eligible.length*rules.approvalPercent/100):1;
      await tx.familyGroup.update({where:{id},data:{status:'COMPLETED'}});
      await this.rewards.evaluate(tx,group);
      const redemption=await tx.familyRedemption.create({data:{groupId:id,requestedBy:actor.id,amount:group.balance,goldWeight:group.goldBalance,eligibleCustomerIds:eligible,approvalCustomerIds:[actor.id],requiredApprovals:required}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_REDEMPTION_REQUESTED',entityType:'FamilyGroup',entityId:id,newValue:redemption});
      await this.families.notify(tx,id,'Family redemption requested','Review the redemption request and provide consent if required.');return redemption;
    });
  }
  async consent(actor:CustomerActor,id:string,redemptionId:string){
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);await this.families.access(tx,actor,id);
      const r=await tx.familyRedemption.findFirst({where:{id:redemptionId,groupId:id,status:'REQUESTED'}});
      if(!r||!r.eligibleCustomerIds.includes(actor.id))throw AppException.notFound('Redemption');
      if(r.approvalCustomerIds.includes(actor.id))return r;
      const result=await tx.familyRedemption.update({where:{id:r.id},data:{approvalCustomerIds:{push:actor.id}}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_REDEMPTION_CONSENTED',entityType:'FamilyGroup',entityId:id,newValue:{redemptionId}});return result;
    });
  }
  async review(actor:StaffActor,id:string,redemptionId:string,dto:RedemptionReviewDto){
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);const group=await this.families.access(tx,actor,id);
      const r=await tx.familyRedemption.findFirst({where:{id:redemptionId,groupId:id}});if(!r)throw AppException.notFound('Redemption');
      if((dto.status==='COMPLETED'&&r.status!=='APPROVED')||(dto.status!=='COMPLETED'&&r.status!=='REQUESTED'))throw AppException.conflict('INVALID_TRANSITION','Invalid redemption transition');
      if(dto.status!=='REJECTED'&&r.approvalCustomerIds.length<r.requiredApprovals)throw AppException.conflict('CONSENT_REQUIRED','Required family consent is incomplete');
      if(dto.status==='COMPLETED'){
        if(!dto.reference?.trim())throw new AppException('REFERENCE_REQUIRED','Record the showroom invoice or fulfillment reference');
        if(!r.amount.eq(group.balance)||!r.goldWeight.eq(group.goldBalance))throw AppException.conflict('BALANCE_CHANGED','Reconcile the family balance before redemption');
        await tx.familyLedgerEntry.create({data:{groupId:id,redemptionId:r.id,type:'REDEMPTION',amount:r.amount.negated(),goldWeight:r.goldWeight.negated(),balanceAfter:0,goldBalanceAfter:0,reason:dto.notes}});
        await tx.familyGroup.update({where:{id},data:{balance:0,goldBalance:0}});
      }
      const result=await tx.familyRedemption.update({where:{id:r.id},data:{status:dto.status,reviewedBy:actor.id,notes:dto.notes,reference:dto.reference}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:`FAMILY_REDEMPTION_${dto.status}`,entityType:'FamilyGroup',entityId:id,newValue:result});
      await this.families.notify(tx,id,'Family redemption updated',`Your redemption is ${dto.status.toLowerCase()}.`);return result;
    });
  }
  /** One reminder per group, a week before maturity. */
  @Cron('0 15 10 * * *',{timeZone:'Asia/Kolkata'})
  async dailyMaturityReminders(){if(process.env.NODE_ENV!=='test')await this.maturityReminders(new Date());}
  async maturityReminders(now:Date){
    const rows=await this.families.prisma.familyGroup.findMany({where:{status:'ACTIVE',maturityDate:{gt:now,lte:new Date(now.getTime()+7*86400000)}},select:{id:true,name:true,maturityDate:true},take:1000});
    for(const g of rows){try{await this.families.prisma.runInTransaction(tx=>this.families.notify(tx,g.id,'Family savings maturing soon',`${g.name} matures on ${formatDisplayDate(g.maturityDate)}. Review your rewards and redemption options.`,{type:'MATURITY_REMINDER',dedupeKey:`family-maturity-${g.id}`}));}catch{this.logger.error(`Family maturity reminder failed: ${g.id}`);}}
    return rows.length;
  }
  @Cron('0 15 * * * *')
  async mature(){if(process.env.NODE_ENV!=='test')await this.matureDue(new Date());}
  /** Completes active groups whose maturity date has passed; safe to rerun. Returns the number completed. */
  async matureDue(now:Date){
    const rows=await this.families.prisma.familyGroup.findMany({where:{status:'ACTIVE',maturityDate:{lte:now}},take:100,orderBy:{maturityDate:'asc'}});
    let completed=0;
    for(const row of rows){try{await this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,row.id);const g=await tx.familyGroup.findUniqueOrThrow({where:{id:row.id}});if(g.status!=='ACTIVE'||g.maturityDate>now)return;
      await tx.familyGroup.update({where:{id:g.id},data:{status:'COMPLETED'}});await this.rewards.evaluate(tx,g);
      await this.families.audit.record(tx,{tenantId:g.tenantId,actor:{type:'system'},action:'FAMILY_MATURED',entityType:'FamilyGroup',entityId:g.id});
      await this.families.notify(tx,g.id,'Family savings completed','Your family savings have matured. Review your rewards and redemption options.');
      completed++;
    });}catch{this.logger.error(`Family maturity processing failed: ${row.id}`);}}
    return completed;
  }
}
