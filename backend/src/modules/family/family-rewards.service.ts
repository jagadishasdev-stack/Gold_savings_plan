import { Injectable } from '@nestjs/common';
import { FamilyContribution, FamilyGroup, Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { Tx } from '../../prisma/prisma.service';
import { FamilyService, lockFamily, snapshot } from './family.service';
import { GiftDto, RewardRuleDto, RewardStatusDto } from './family.dto';

// India business-month boundaries; stored instants stay in UTC.
export function monthWindow(now:Date,offset=0) {
  const local=new Date(now.getTime()+19800000);
  const y=local.getUTCFullYear(),m=local.getUTCMonth()+offset;
  const start=new Date(Date.UTC(y,m,1)-19800000),end=new Date(Date.UTC(y,m+1,1)-19800000);
  return {start,end,key:new Date(Date.UTC(y,m,1)).toISOString().slice(0,7)};
}
@Injectable()
export class FamilyRewardsService {
  constructor(private readonly families:FamilyService) {}
  async gifts(actor:StaffActor) {return this.families.prisma.familyGift.findMany({where:{tenantId:actor.tenantId},include:{branch:{select:{name:true}}},orderBy:{name:'asc'}});}
  async saveGift(actor:StaffActor,dto:GiftDto,id?:string) {
    if(actor.branchId) throw AppException.forbidden('Shared reward inventory requires tenant access');
    return this.families.prisma.runInTransaction(async tx=>{
      if(id){await tx.$queryRaw`SELECT id FROM family_gifts WHERE id=${id}::uuid FOR UPDATE`;if(!await tx.familyGift.findFirst({where:{id,tenantId:actor.tenantId}}))throw AppException.notFound('Gift');}
      if(dto.branchId&&!await tx.branch.findFirst({where:{id:dto.branchId,tenantId:actor.tenantId,deletedAt:null}}))throw AppException.notFound('Branch');
      if(dto.startsAt&&dto.endsAt&&new Date(dto.startsAt)>=new Date(dto.endsAt))throw new AppException('INVALID_DATES','The gift end date must follow its start date');
      const data={...dto,tenantId:actor.tenantId,branchId:dto.branchId??null,startsAt:dto.startsAt?new Date(dto.startsAt):null,endsAt:dto.endsAt?new Date(dto.endsAt):null};
      const gift=id?await tx.familyGift.update({where:{id},data}):await tx.familyGift.create({data});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_GIFT_SAVED',entityType:'FamilyGift',entityId:gift.id,newValue:gift});return gift;
    });
  }
  async rules(actor:StaffActor) {return this.families.prisma.familyRewardRule.findMany({where:{plan:{tenantId:actor.tenantId}},include:{gift:true,plan:{select:{name:true}}},orderBy:{startsAt:'desc'}});}
  async saveRule(actor:StaffActor,dto:RewardRuleDto,id?:string) {
    if(actor.branchId)throw AppException.forbidden('Reward rules require tenant access');
    if(new Date(dto.startsAt)>=new Date(dto.endsAt))throw new AppException('INVALID_DATES','Reward end must follow start');
    if(!await this.families.prisma.familyPlan.findFirst({where:{id:dto.planId,tenantId:actor.tenantId}})||!await this.families.prisma.familyGift.findFirst({where:{id:dto.giftId,tenantId:actor.tenantId}}))throw AppException.notFound('Plan or gift');
    return this.families.prisma.runInTransaction(async tx=>{
      if(id&&!await tx.familyRewardRule.findFirst({where:{id,plan:{tenantId:actor.tenantId}}}))throw AppException.notFound('Rule');
      const data={...dto,startsAt:new Date(dto.startsAt),endsAt:new Date(dto.endsAt)};
      const rule=id?await tx.familyRewardRule.update({where:{id},data}):await tx.familyRewardRule.create({data});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_REWARD_RULE_SAVED',entityType:'FamilyRewardRule',entityId:rule.id,newValue:rule});return rule;
    });
  }

  /** Caller holds the family row lock. Stock is reserved atomically at earning. */
  async evaluate(tx:Tx,group:FamilyGroup,contribution?:FamilyContribution,now=new Date()) {
    const plan=await tx.familyPlan.findUniqueOrThrow({where:{id:group.planId}});
    if(!plan.giftsEnabled)return;
    const rules=await tx.familyRewardRule.findMany({where:{planId:plan.id,enabled:true,startsAt:{lte:now},endsAt:{gte:now}},orderBy:{giftId:'asc'}});
    const count=await tx.familyMember.count({where:{groupId:group.id,status:'ACTIVE'}});
    const total=await tx.familyContribution.aggregate({where:{groupId:group.id,payment:{status:'SUCCESS'}},_sum:{amount:true},_count:true});
    const monthly=rules.some(r=>r.trigger==='MONTHLY')?await tx.$queryRaw<{month:string;amount:Prisma.Decimal;count:bigint}[]>`
      SELECT to_char(c.created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM') AS month,
             sum(c.amount) AS amount, count(*) AS count
      FROM family_contributions c JOIN family_payments p ON p.id=c.payment_id
      WHERE c.group_id=${group.id}::uuid AND p.status='SUCCESS'
      GROUP BY 1`:[];
    const months=new Map(monthly.map(m=>[m.month,m]));
    for(const rule of rules){
      if(count<rule.requiredMembers)continue;
      let key:string|undefined;
      if(rule.trigger==='CONTRIBUTION'&&contribution&&contribution.amount.gte(rule.minimumAmount))key=contribution.id;
      if(rule.trigger==='MILESTONE'&&(total._sum.amount??new Prisma.Decimal(0)).gte(rule.minimumAmount)&&total._count>=rule.requiredContributions)key='milestone';
      if(rule.trigger==='MATURITY'&&group.maturityDate<=now&&total._count>=rule.requiredContributions&&(total._sum.amount??new Prisma.Decimal(0)).gte(rule.minimumAmount))key='maturity';
      if(rule.trigger==='FESTIVAL'&&contribution&&contribution.amount.gte(rule.minimumAmount))key='festival';
      if(rule.trigger==='ANNIVERSARY'&&now.getTime()-group.createdAt.getTime()>=365*86400000&&(total._sum.amount??new Prisma.Decimal(0)).gte(rule.minimumAmount))key=`anniversary-${Math.floor((now.getTime()-group.createdAt.getTime())/(365*86400000))}`;
      if(rule.trigger==='MONTHLY'){
        let qualifies=true;
        for(let i=0;i<rule.consecutiveMonths;i++){
          const w=monthWindow(now,-i);
          const totals=months.get(w.key);
          if(!totals||Number(totals.count)<rule.requiredContributions||totals.amount.lt(rule.minimumAmount)){qualifies=false;break;}
        }
        if(qualifies)key=monthWindow(now).key;
      }
      if(!key)continue;
      if(await tx.familyReward.findUnique({where:{groupId_ruleId_dedupeKey:{groupId:group.id,ruleId:rule.id,dedupeKey:key}}}))continue;
      await tx.$queryRaw`SELECT id FROM family_gifts WHERE id=${rule.giftId}::uuid FOR UPDATE`;
      const gift=await tx.familyGift.findUniqueOrThrow({where:{id:rule.giftId}});
      if(!gift.enabled||(!gift.allowBackorder&&gift.stock<=0))continue;
      // Gift availability: its branch (if any) and its own date window.
      if((gift.branchId&&gift.branchId!==group.branchId)||(gift.startsAt&&gift.startsAt>now)||(gift.endsAt&&gift.endsAt<now))continue;
      if(gift.stock>0)await tx.familyGift.update({where:{id:gift.id},data:{stock:{decrement:1}}});
      const reward=await tx.familyReward.create({data:{groupId:group.id,ruleId:rule.id,memberId:rule.trigger==='CONTRIBUTION'?contribution?.memberId:undefined,dedupeKey:key,giftSnapshot:snapshot(gift),reason:rule.name}});
      await this.families.audit.record(tx,{tenantId:group.tenantId,actor:{type:'system'},action:'FAMILY_REWARD_EARNED',entityType:'FamilyGroup',entityId:group.id,newValue:{rewardId:reward.id,ruleId:rule.id}});
      await this.families.notify(tx,group.id,'Your family earned a reward',`${gift.name}: ${rule.name}`);
    }
  }
  async transition(actor:StaffActor,groupId:string,id:string,dto:RewardStatusDto) {
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,groupId);const group=await this.families.access(tx,actor,groupId);
      const r=await tx.familyReward.findFirst({where:{id,groupId}});if(!r)throw AppException.notFound('Reward');
      const next:Record<string,string[]>={EARNED:['PENDING','APPROVED','CANCELLED','EXPIRED'],PENDING:['APPROVED','CANCELLED','EXPIRED'],APPROVED:['PREPARED','CANCELLED'],PREPARED:['DELIVERED','CANCELLED'],DELIVERED:['FULFILLED']};
      if(!next[r.status]?.includes(dto.status))throw AppException.conflict('INVALID_TRANSITION','Invalid reward transition');
      if(['DELIVERED','FULFILLED'].includes(dto.status)&&!dto.reference?.trim())throw new AppException('REFERENCE_REQUIRED','Add a collection or delivery reference');
      const result=await tx.familyReward.update({where:{id},data:{status:dto.status,fulfillments:{create:{actorId:actor.id,branchId:group.branchId,status:dto.status,notes:dto.notes,reference:dto.reference}}}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_REWARD_UPDATED',entityType:'FamilyGroup',entityId:groupId,newValue:{rewardId:id,...dto}});
      await this.families.notify(tx,groupId,'Family reward updated',`Your reward is now ${dto.status.toLowerCase()}.`);return result;
    });
  }
}
