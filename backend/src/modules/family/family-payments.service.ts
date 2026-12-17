import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { CustomerActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { formatINR, toPaise, fromPaise } from '../../common/utils/money';
import { AuditActor } from '../audit-logs/audit.service';
import { PAYMENT_GATEWAY, GatewayPayment, PaymentGatewayService } from '../payments/gateways/payment-gateway';
import { VerifyCheckoutDto } from '../payments/dto/payment.dto';
import { FamilyPaymentDto } from './family.dto';
import { FamilyService, lockFamily, rulesOf } from './family.service';
import { FamilyRewardsService } from './family-rewards.service';

@Injectable()
export class FamilyPaymentsService {
  private readonly logger=new Logger(FamilyPaymentsService.name);
  private cursor:string|undefined;
  private running=false;
  constructor(private readonly families:FamilyService,private readonly rewards:FamilyRewardsService,@Inject(PAYMENT_GATEWAY) private readonly gateway:PaymentGatewayService,@Inject(APP_CONFIG) private readonly config:AppConfig) {}
  async start(actor:CustomerActor,id:string,dto:FamilyPaymentDto){
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);const group=await this.families.access(tx,actor,id);const rules=rulesOf(group.rulesSnapshot);
      const member=await tx.familyMember.findUniqueOrThrow({where:{groupId_customerId:{groupId:id,customerId:actor.id}}});
      const existing=await tx.familyPayment.findUnique({where:{memberId_idempotencyKey:{memberId:member.id,idempotencyKey:dto.idempotencyKey}}});
      if(existing){if(existing.provider!==this.gateway.provider)throw AppException.conflict('PROVIDER_CHANGED','Contact the showroom about this payment');if(!existing.amount.eq(dto.amount))throw AppException.conflict('IDEMPOTENCY_CONFLICT','This request key was used for a different amount');return {...existing,checkout:this.gateway.checkoutParams({providerOrderId:existing.providerOrderId,amountPaise:toPaise(existing.amount),currency:existing.currency})};}
      if(group.status!=='ACTIVE'||group.maturityDate<=new Date())throw AppException.conflict('FAMILY_CLOSED','This family is not accepting contributions');
      if(await tx.familyMember.count({where:{groupId:id,status:'ACTIVE'}})<rules.minMembers)throw AppException.conflict('MORE_MEMBERS_REQUIRED',`Invite at least ${rules.minMembers} active members before contributing`);
      const amount=new Prisma.Decimal(dto.amount);
      if(amount.lt(rules.minimumAmount)||amount.gt(rules.maximumAmount))throw new AppException('INVALID_AMOUNT',`Contribute between ${rules.minimumAmount} and ${rules.maximumAmount}`);
      const rate=rules.accountingMode==='GOLD_WEIGHT_ACCUMULATION'?await tx.goldRate.findFirst({where:{tenantId:actor.tenantId,purity:rules.purity!,effectiveFrom:{lte:new Date()}},orderBy:[{effectiveFrom:'desc'},{createdAt:'desc'}]}):null;
      if(rules.accountingMode==='GOLD_WEIGHT_ACCUMULATION'&&!rate)throw AppException.conflict('NO_GOLD_RATE','The showroom must publish a gold rate before payment');
      const order=await this.gateway.createOrder({amountPaise:toPaise(amount),currency:'INR',receipt:`FG-${dto.idempotencyKey.slice(0,30)}`,notes:{familyGroupId:id,customerId:actor.id}});
      const payment=await tx.familyPayment.create({data:{groupId:id,memberId:member.id,idempotencyKey:dto.idempotencyKey,amount,provider:this.gateway.provider,providerOrderId:order.providerOrderId,goldRate:rate?.ratePerGram,goldPurity:rate?.purity,rateTimestamp:rate?.effectiveFrom}});
      await this.families.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_PAYMENT_STARTED',entityType:'FamilyGroup',entityId:id,newValue:{paymentId:payment.id,amount}});
      return {...payment,checkout:this.gateway.checkoutParams({providerOrderId:order.providerOrderId,amountPaise:toPaise(amount),currency:'INR'})};
    },30000);
  }
  async owned(actor:CustomerActor,id:string,paymentId:string){
    await this.families.access(this.families.prisma,actor,id,false,true);
    const p=await this.families.prisma.familyPayment.findFirst({where:{id:paymentId,groupId:id,member:{customerId:actor.id}}});
    if(!p)throw AppException.notFound('Payment');return p;
  }
  async status(actor:CustomerActor,id:string,paymentId:string){
    const p=await this.owned(actor,id,paymentId);
    if(p.provider===this.gateway.provider&&p.status==='PENDING')for(const capture of await this.gateway.fetchOrderPayments(p.providerOrderId))await this.capture(this.gateway.provider,capture,{type:'system'});
    return this.families.prisma.familyPayment.findUnique({where:{id:paymentId},select:{id:true,status:true,amount:true,contribution:true}});
  }
  async verify(actor:CustomerActor,id:string,paymentId:string,dto:VerifyCheckoutDto){
    const p=await this.owned(actor,id,paymentId);
    if(p.provider!==this.gateway.provider||p.providerOrderId!==dto.providerOrderId||!this.gateway.verifyCheckoutSignature(dto))throw AppException.forbidden('Invalid payment signature');
    const capture=await this.gateway.fetchPayment(dto.providerPaymentId);
    if(capture.providerOrderId!==p.providerOrderId)throw AppException.forbidden('Payment belongs to a different order');
    await this.capture(this.gateway.provider,capture,actor);return this.status(actor,id,paymentId);
  }
  async capture(provider:string,p:GatewayPayment,actor:AuditActor):Promise<string|null>{
    const initial=await this.families.prisma.familyPayment.findFirst({where:{provider,providerOrderId:p.providerOrderId}});
    if(!initial)return null;if(p.status!=='captured')return 'not_captured';
    if(!Number.isSafeInteger(p.amountPaise)||p.amountPaise<=0)throw new Error('Invalid capture amount');
    return this.families.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,initial.groupId);
      const payment=await tx.familyPayment.findUniqueOrThrow({where:{id:initial.id},include:{member:true}});
      const group=await tx.familyGroup.findUniqueOrThrow({where:{id:initial.groupId}});
      if(await tx.familyCapture.findUnique({where:{providerPaymentId:p.providerPaymentId}}))return 'duplicate';
      const applied=payment.status==='PENDING'&&payment.amount.eq(fromPaise(p.amountPaise))&&payment.currency===p.currency&&group.status==='ACTIVE'&&payment.member.status==='ACTIVE'&&group.maturityDate>new Date()&&payment.createdAt.getTime()+this.config.payments.orderTtlMinutes*60000>Date.now();
      await tx.familyCapture.create({data:{paymentId:payment.id,providerPaymentId:p.providerPaymentId,amount:fromPaise(p.amountPaise),currency:p.currency,applied,requiresAttention:!applied}});
      if(!applied){await this.families.audit.record(tx,{tenantId:group.tenantId,actor,action:'FAMILY_CAPTURE_REQUIRES_REFUND',entityType:'FamilyGroup',entityId:group.id,newValue:{paymentId:payment.id,providerPaymentId:p.providerPaymentId}});return 'requires_attention';}
      const weight=payment.goldRate?payment.amount.div(payment.goldRate).toDecimalPlaces(6,Prisma.Decimal.ROUND_DOWN):new Prisma.Decimal(0);
      const contribution=await tx.familyContribution.create({data:{groupId:group.id,memberId:payment.memberId,paymentId:payment.id,receiptNumber:`FGR-${payment.id}`,amount:payment.amount,goldPurity:payment.goldPurity,goldRate:payment.goldRate,goldWeight:payment.goldRate?weight:null,rateTimestamp:payment.rateTimestamp}});
      const sums=await tx.familyLedgerEntry.aggregate({where:{groupId:group.id},_sum:{amount:true,goldWeight:true}});
      const balance=(sums._sum.amount??new Prisma.Decimal(0)).plus(payment.amount),goldBalance=(sums._sum.goldWeight??new Prisma.Decimal(0)).plus(weight);
      await tx.familyLedgerEntry.create({data:{groupId:group.id,contributionId:contribution.id,type:'CONTRIBUTION',amount:payment.amount,goldWeight:weight,balanceAfter:balance,goldBalanceAfter:goldBalance,reason:'Verified family contribution'}});
      const updated=await tx.familyGroup.update({where:{id:group.id},data:{balance,goldBalance}});
      await tx.familyPayment.update({where:{id:payment.id},data:{status:'SUCCESS'}});
      await this.rewards.evaluate(tx,updated,contribution);
      const payer=await tx.customer.findUniqueOrThrow({where:{id:payment.member.customerId},select:{fullName:true}});
      await this.families.notifications.notify(tx,{tenantId:group.tenantId,customerId:payment.member.customerId,type:'PAYMENT_SUCCESS',title:'Contribution successful',body:`Your contribution of ${formatINR(payment.amount)} to ${group.name} is verified. Receipt ${contribution.receiptNumber}.`,data:{groupId:group.id,link:`/family/${group.id}`}});
      await this.families.notify(tx,group.id,'Family contribution received',`${payer.fullName} contributed ${formatINR(payment.amount)} to ${group.name}.`,{exceptCustomerId:payment.member.customerId});
      await this.families.audit.record(tx,{tenantId:group.tenantId,actor,action:'FAMILY_CONTRIBUTION_VERIFIED',entityType:'FamilyGroup',entityId:group.id,newValue:{contributionId:contribution.id,paymentId:payment.id}});
      return 'applied';
    });
  }
  @Cron('0 */5 * * * *')
  async reconcile(){
    if(this.running||process.env.NODE_ENV==='test')return;this.running=true;
    try{
      const rows=await this.families.prisma.familyPayment.findMany({where:{status:'PENDING',provider:this.gateway.provider},orderBy:{id:'asc'},take:100,...(this.cursor?{cursor:{id:this.cursor},skip:1}:{})});
      for(const p of rows){try{for(const c of await this.gateway.fetchOrderPayments(p.providerOrderId))await this.capture(p.provider,c,{type:'system'});}catch{this.logger.error(`Family payment reconciliation failed: ${p.id}`);}}
      this.cursor=rows.length===100?rows[rows.length-1].id:undefined;
    }finally{this.running=false;}
  }
}
