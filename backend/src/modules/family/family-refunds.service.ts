import { Prisma } from '@prisma/client';
import { Inject, Injectable } from '@nestjs/common';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { toPaise, fromPaise } from '../../common/utils/money';
import { AuditActor } from '../audit-logs/audit.service';
import { GatewayRefund, PAYMENT_GATEWAY, PaymentGatewayService } from '../payments/gateways/payment-gateway';
import { FamilyService, lockFamily } from './family.service';
@Injectable()
export class FamilyRefundsService {
  constructor(private readonly families:FamilyService,@Inject(PAYMENT_GATEWAY)private readonly gateway:PaymentGatewayService){}
  async captures(actor:StaffActor,id:string){await this.families.access(this.families.prisma,actor,id);return this.families.prisma.familyCapture.findMany({where:{payment:{groupId:id}},include:{refund:true},orderBy:{createdAt:'desc'},take:100});}
  async request(actor:StaffActor,id:string,captureId:string,reason:string){
    const capture=await this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);await this.families.access(tx,actor,id);
      const c=await tx.familyCapture.findFirst({where:{id:captureId,payment:{groupId:id}},include:{payment:true,refund:true}});
      if(!c)throw AppException.notFound('Capture');
      if(c.payment.provider!==this.gateway.provider)throw AppException.conflict('PROVIDER_CHANGED','Refund through the original provider');
      if(c.refund)throw AppException.conflict('REFUND_EXISTS','A refund already exists; reconcile its provider status before retrying');
      // Refund successful contributions only before redemption has been requested.
      if(c.applied&&await tx.familyRedemption.count({where:{groupId:id,status:{in:['REQUESTED','APPROVED','COMPLETED']}}}))throw AppException.conflict('REDEMPTION_PENDING','Resolve the redemption before refunding savings');
      await tx.familyRefund.create({data:{captureId:c.id,amount:c.amount,reason,requestedBy:actor.id}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_REFUND_REQUESTED',entityType:'FamilyGroup',entityId:id,newValue:{captureId,reason}});
      return c;
    });
    // Never automatically repeat an ambiguous network failure: a refund may already exist at the provider.
    try{
      const r=await this.gateway.refund({providerPaymentId:capture.providerPaymentId,amountPaise:toPaise(capture.amount),notes:{familyGroupId:id,captureId,reason}});
      await this.families.prisma.familyRefund.updateMany({where:{captureId,providerRefundId:null},data:{providerRefundId:r.providerRefundId}});
      if(r.status==='processed'||r.status==='failed')await this.apply(this.gateway.provider,r,actor);
      return this.families.prisma.familyRefund.findUnique({where:{captureId}});
    }catch{
      throw AppException.conflict('REFUND_RECONCILIATION_REQUIRED','The provider response could not be confirmed. Reconcile the refund with the payment provider before retrying.');
    }
  }
  async apply(provider:string,r:GatewayRefund,actor:AuditActor):Promise<string|null>{
    const capture=await this.families.prisma.familyCapture.findFirst({where:{providerPaymentId:r.providerPaymentId,payment:{provider}},include:{payment:true}});
    if(!capture)return null;
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,capture.payment.groupId);
      const refund=await tx.familyRefund.findUnique({where:{captureId:capture.id}});
      if(!refund)throw AppException.conflict('UNEXPECTED_REFUND','Record an authorized refund request before applying the provider refund');
      if(refund.providerRefundId&&refund.providerRefundId!==r.providerRefundId)throw AppException.conflict('REFUND_MISMATCH','Refund reference mismatch');
      if(!Number.isSafeInteger(r.amountPaise)||!refund.amount.eq(fromPaise(r.amountPaise)))throw AppException.conflict('REFUND_MISMATCH','Refund amount mismatch');
      if(refund.status==='PROCESSED')return 'duplicate';
      if(r.status==='pending')return 'pending';
      if(r.status==='failed'){await tx.familyRefund.update({where:{id:refund.id},data:{status:'FAILED',providerRefundId:r.providerRefundId}});return 'failed';}
      const group=await tx.familyGroup.findUniqueOrThrow({where:{id:capture.payment.groupId}});
      if(capture.applied){
        const contribution=await tx.familyContribution.findUniqueOrThrow({where:{paymentId:capture.paymentId}});
        const gold=contribution.goldWeight??new Prisma.Decimal(0);
        if(group.balance.lt(refund.amount)||group.goldBalance.lt(gold))throw AppException.conflict('REFUND_BALANCE','Insufficient unredeemed balance; manual reconciliation required');
        const balance=group.balance.minus(refund.amount),goldBalance=group.goldBalance.minus(gold);
        await tx.familyLedgerEntry.create({data:{groupId:group.id,refundId:refund.id,type:'REFUND',amount:refund.amount.negated(),goldWeight:gold.negated(),balanceAfter:balance,goldBalanceAfter:goldBalance,reason:refund.reason}});
        await tx.familyGroup.update({where:{id:group.id},data:{balance,goldBalance}});
        await tx.familyPayment.update({where:{id:capture.paymentId},data:{status:'REFUNDED'}});
        // Suspend unfulfilled benefits for review after a financial reversal; never erase earned history.
        await tx.familyReward.updateMany({where:{groupId:group.id,status:{in:['EARNED','APPROVED','PREPARED']}},data:{status:'PENDING'}});
        await this.families.notify(tx,group.id,'Family contribution refunded','Your ledger records the refund. Unfulfilled rewards require showroom review.');
      }
      await tx.familyRefund.update({where:{id:refund.id},data:{status:'PROCESSED',providerRefundId:r.providerRefundId,processedAt:new Date()}});
      await this.families.audit.record(tx,{tenantId:group.tenantId,actor,action:'FAMILY_REFUND_PROCESSED',entityType:'FamilyGroup',entityId:group.id,newValue:{refundId:refund.id,captureId:capture.id}});
      return 'refunded';
    });
  }
}
