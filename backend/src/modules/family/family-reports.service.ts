import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { FamilyService, lockFamily } from './family.service';
import { FamilyQuery } from './family.dto';
@Injectable()
export class FamilyReportsService {
  constructor(private readonly families:FamilyService){}
  async report(actor:StaffActor,q:FamilyQuery){
    // Group filters (branch, plan, type, search) apply to every figure; the date range applies to each figure's own date.
    const group=this.families.scope(actor,{...q,from:undefined,to:undefined});
    const within=(q.from||q.to)?{...(q.from&&{gte:new Date(q.from)}),...(q.to&&{lte:new Date(q.to)})}:undefined;
    const p=this.families.prisma;
    const [groups,active,completed,newGroups,contributions,rewards,pending,redemptions,top]=await p.$transaction([
      p.familyGroup.count({where:group}),p.familyGroup.count({where:{...group,status:'ACTIVE'}}),p.familyGroup.count({where:{...group,status:'COMPLETED'}}),
      p.familyGroup.count({where:{...group,createdAt:within}}),
      p.familyContribution.aggregate({where:{group,createdAt:within},_sum:{amount:true,goldWeight:true},_avg:{amount:true},_count:true}),
      p.familyReward.count({where:{group,earnedAt:within}}),p.familyReward.count({where:{group,earnedAt:within,status:{in:['EARNED','PENDING','APPROVED','PREPARED','DELIVERED']}}}),
      p.familyRedemption.count({where:{group,status:'COMPLETED',createdAt:within}}),
      p.familyContribution.groupBy({by:['groupId'],where:{group,createdAt:within},_sum:{amount:true},_count:{_all:true},orderBy:{_sum:{amount:'desc'}},take:10}),
    ]);
    // Reward cost uses the gift value captured when the reward was earned; cancelled and expired rewards cost nothing.
    const costed=await p.familyReward.findMany({where:{group,earnedAt:within,status:{notIn:['CANCELLED','EXPIRED']}},select:{giftSnapshot:true}});
    const rewardCost=costed.reduce((s,r)=>s.plus(new Prisma.Decimal((r.giftSnapshot as {value?:string}).value??0)),new Prisma.Decimal(0));
    const names=await p.familyGroup.findMany({where:{id:{in:top.map(t=>t.groupId)}},select:{id:true,code:true,name:true}});
    const topGroups=top.map(t=>({...names.find(n=>n.id===t.groupId)!,amount:t._sum?.amount??new Prisma.Decimal(0),contributions:(t._count as {_all:number})._all}));
    return {groups,active,completed,newGroups,contributions,rewards,pendingRewards:pending,rewardCost,redemptions,topGroups};
  }
  async reconciliation(actor:StaffActor,q:FamilyQuery){
    const page=await this.families.list(actor,q);
    const items=[];
    for(const row of page.items){
      items.push(await this.families.prisma.runInTransaction(async tx=>{
        await lockFamily(tx,row.id);const g=await this.families.access(tx,actor,row.id);
        const ledger=await tx.familyLedgerEntry.aggregate({where:{groupId:g.id},_sum:{amount:true,goldWeight:true}});
        const contributions=await tx.familyContribution.aggregate({where:{groupId:g.id},_sum:{amount:true,goldWeight:true}});
        const captures=await tx.familyCapture.aggregate({where:{payment:{groupId:g.id},applied:true},_sum:{amount:true}});
        const redemptions=await tx.familyRedemption.aggregate({where:{groupId:g.id,status:'COMPLETED'},_sum:{amount:true,goldWeight:true}});
        const refunds=await tx.familyRefund.aggregate({where:{capture:{payment:{groupId:g.id},applied:true},status:'PROCESSED'},_sum:{amount:true}});
        const refundedGold=await tx.familyContribution.aggregate({where:{groupId:g.id,payment:{status:'REFUNDED'}},_sum:{goldWeight:true}});
        const attention=await tx.familyCapture.count({where:{payment:{groupId:g.id},requiresAttention:true,OR:[{refund:null},{refund:{status:{not:'PROCESSED'}}}]}});
        const zero=new Prisma.Decimal(0),net=(contributions._sum.amount??zero).minus(redemptions._sum.amount??zero).minus(refunds._sum.amount??zero),gold=(contributions._sum.goldWeight??zero).minus(redemptions._sum.goldWeight??zero).minus(refundedGold._sum.goldWeight??zero);
        return {id:g.id,code:g.code,name:g.name,paymentTotal:captures._sum.amount??zero,contributionTotal:contributions._sum.amount??zero,refundTotal:refunds._sum.amount??zero,ledgerTotal:ledger._sum.amount??zero,cachedBalance:g.balance,goldLedger:ledger._sum.goldWeight??zero,cachedGold:g.goldBalance,requiresAttention:attention,
          matches:net.eq(ledger._sum.amount??zero)&&net.eq(g.balance)&&gold.eq(ledger._sum.goldWeight??zero)&&gold.eq(g.goldBalance)&&(captures._sum.amount??zero).eq(contributions._sum.amount??zero)};
      }));
    }
    return {...page,items};
  }
}
