import { Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { NotificationType, Prisma } from '@prisma/client';
import { Actor, CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { addMonthsUTC } from '../../common/utils/dates';
import { Db, PrismaService, Tx } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { AppConfigService } from '../app-config/app-config.service';
import { NotificationService } from '../notifications/notification.service';
import { AcceptInvitationDto, CreateFamilyDto, FamilyPlanDto, FamilyQuery, PlanSnapshot, FamilyStatusDto, FamilyEntriesQuery } from './family.dto';

export const hashInvite = (token: string) => createHash('sha256').update(token).digest('hex');
export const snapshot = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const rulesOf = (v: Prisma.JsonValue) => v as unknown as PlanSnapshot;
/** Members who may invite and manage invitations. */
export const INVITERS = ['OWNER', 'MANAGER'] as const;
export async function lockFamily(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM family_groups WHERE id = ${id}::uuid FOR UPDATE`;
}

@Injectable()
export class FamilyService {
  constructor(readonly prisma: PrismaService, readonly audit: AuditService, readonly notifications: NotificationService, readonly config: AppConfigService) {}

  scope(actor: Actor, q?: FamilyQuery): Prisma.FamilyGroupWhereInput {
    return { tenantId: actor.tenantId,
      ...(actor.type === 'staff' ? { ...(actor.branchId || q?.branchId ? { branchId: actor.branchId ?? q?.branchId } : {}) }
        : { members: { some: { customerId: actor.id } } }),
      ...(q?.planId && { planId: q.planId }), ...(q?.familyType && { familyType: q.familyType }),
      ...((q?.from || q?.to) && { createdAt: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) } }),
      ...(q?.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } },
        { members: { some: { customer: { fullName: { contains: q.search, mode: 'insensitive' } } } } },
        ...(actor.type === 'staff' ? [{ members: { some: { customer: { mobile: { contains: q.search } } } } }] : [])] }),
    };
  }

  /** `roles`: true = owner only, or the member roles allowed for this action. */
  async access(db: Db, actor: Actor, id: string, roles: boolean | readonly string[] = false, historical = false) {
    const group = await db.familyGroup.findFirst({ where: { id, ...this.scope(actor) } });
    if (!group) throw AppException.notFound('Family');
    if (actor.type === 'customer') {
      const allowed = roles === true ? ['OWNER'] : roles || null;
      const member = await db.familyMember.findUnique({ where: { groupId_customerId: { groupId: id, customerId: actor.id } } });
      if (!member || (!historical && member.status !== 'ACTIVE') || (allowed && !allowed.includes(member.role))) throw AppException.forbidden('Active family owner/member access required');
    }
    return group;
  }

  async plans(actor: Actor) {
    return this.prisma.familyPlan.findMany({ where: { tenantId: actor.tenantId, ...(actor.type === 'customer' && { enabled: true, scheme: { status: 'ACTIVE', deletedAt: null } }) }, include: { scheme: { select: { name: true } } }, orderBy: { createdAt: 'desc' } });
  }

  async savePlan(actor: StaffActor, dto: FamilyPlanDto, id?: string) {
    if (actor.branchId) throw AppException.forbidden('Only tenant administrators can change shared plans');
    if (dto.minMembers > dto.maxMembers || new Prisma.Decimal(dto.minimumAmount).lte(0) || new Prisma.Decimal(dto.minimumAmount).gt(dto.maximumAmount)) throw new AppException('INVALID_PLAN','Check contribution amounts and member limits');
    if (dto.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && !dto.purity) throw new AppException('PURITY_REQUIRED','Choose a gold purity');
    if (dto.milestones.length > 100 || dto.milestones.some(x => new Prisma.Decimal(x).lte(0))) throw new AppException('INVALID_MILESTONES','Use up to 100 positive milestone amounts');
    if (dto.targetAmount && new Prisma.Decimal(dto.targetAmount).lte(0)) throw new AppException('INVALID_TARGET','Target must be positive');
    if (!await this.prisma.scheme.findFirst({ where: { id: dto.schemeId, tenantId: actor.tenantId, deletedAt: null } })) throw AppException.notFound('Scheme');
    if (await this.prisma.branch.count({ where: { id: { in: [...new Set(dto.branchIds)] }, tenantId: actor.tenantId, status: 'ACTIVE' } }) !== new Set(dto.branchIds).size) throw AppException.notFound('Branch');
    return this.prisma.runInTransaction(async tx => {
      if (id && !await tx.familyPlan.findFirst({ where: { id, tenantId: actor.tenantId } })) throw AppException.notFound('Plan');
      const data = { ...dto, tenantId: actor.tenantId, purity: dto.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' ? dto.purity : null, targetAmount: dto.targetAmount ?? null };
      const plan = id ? await tx.familyPlan.update({ where: { id }, data }) : await tx.familyPlan.create({ data });
      await this.audit.record(tx,{ tenantId: actor.tenantId, actor, action:'FAMILY_PLAN_SAVED', entityType:'FamilyPlan',entityId:plan.id,newValue:plan });
      return plan;
    });
  }

  async create(actor: CustomerActor, dto: CreateFamilyDto) {
    return this.prisma.runInTransaction(async tx => {
      const plan = await tx.familyPlan.findFirst({ where: { id: dto.planId, tenantId: actor.tenantId, enabled: true, scheme: { status: 'ACTIVE', deletedAt: null } } });
      if (!plan) throw AppException.notFound('Family plan');
      if (plan.updatedAt.toISOString() !== new Date(dto.planVersion).toISOString()) throw AppException.conflict('PLAN_CHANGED','Review the latest plan terms before joining');
      if (plan.branchIds.length && !plan.branchIds.includes(dto.branchId)) throw AppException.forbidden('This plan is not available at this branch');
      if (!await tx.branch.findFirst({ where: { id: dto.branchId, tenantId: actor.tenantId, status: 'ACTIVE', deletedAt: null } })) throw AppException.notFound('Branch');
      const group = await tx.familyGroup.create({ data: { tenantId:actor.tenantId, branchId:dto.branchId, planId:plan.id, ownerCustomerId:actor.id,
        name:dto.name.trim(), familyType:dto.familyType, code:`FAM-${new Date().getFullYear()}-${randomBytes(6).toString('hex').toUpperCase()}`,
        rulesSnapshot:snapshot(plan), maturityDate:addMonthsUTC(new Date(),plan.durationMonths),
        members:{create:{customerId:actor.id,role:'OWNER'}} } });
      await this.audit.record(tx,{ tenantId:actor.tenantId,actor,action:'FAMILY_CREATED',entityType:'FamilyGroup',entityId:group.id,newValue:group });
      await this.notify(tx,group.id,'Family savings created',`${group.name} is ready. Invite your family to start saving together.`);
      return group;
    });
  }

  async list(actor: Actor, q: FamilyQuery) {
    const where=this.scope(actor,q);
    const [items,total]=await this.prisma.$transaction([this.prisma.familyGroup.findMany({where,include:{plan:{select:{name:true}},_count:{select:{members:true,contributions:true}}},orderBy:{createdAt:'desc'},...skipTake(q)}),this.prisma.familyGroup.count({where})]);
    const safeItems = actor.type === 'customer' ? await Promise.all(items.map(async g => {
      const m = await this.prisma.familyMember.findUniqueOrThrow({where:{groupId_customerId:{groupId:g.id,customerId:actor.id}}});
      return m.status === 'ACTIVE' ? g : {...g,balance:undefined,goldBalance:undefined,_count:undefined};
    })) : items;
    return paginate(safeItems,total,q);
  }

  async entries(actor:Actor,id:string,kind:'contributions'|'ledger',q:FamilyEntriesQuery){
    await this.access(this.prisma,actor,id,false,true);
    const member=actor.type==='customer'?await this.prisma.familyMember.findUniqueOrThrow({where:{groupId_customerId:{groupId:id,customerId:actor.id}}}):null;
    if(member&&member.status!=='ACTIVE'&&kind==='ledger')throw AppException.forbidden('Only your contribution history remains accessible');
    const createdAt=(q.from||q.to)?{...(q.from&&{gte:new Date(q.from)}),...(q.to&&{lte:new Date(q.to)})}:undefined;
    if(kind==='contributions'){
      const where={groupId:id,...(member&&member.status!=='ACTIVE'?{memberId:member.id}:q.memberId?{memberId:q.memberId}:{}),createdAt};
      const [items,total]=await this.prisma.$transaction([this.prisma.familyContribution.findMany({where,include:{member:{select:{customer:{select:{fullName:true}}}}},orderBy:[{createdAt:'desc'},{id:'desc'}],...skipTake(q)}),this.prisma.familyContribution.count({where})]);return paginate(items,total,q);
    }
    const where={groupId:id,createdAt};const [items,total]=await this.prisma.$transaction([this.prisma.familyLedgerEntry.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],...skipTake(q)}),this.prisma.familyLedgerEntry.count({where})]);return paginate(items,total,q);
  }
  async status(actor:StaffActor,id:string,dto:FamilyStatusDto){
    return this.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);const g=await this.access(tx,actor,id);
      const next:Record<string,string[]>={ACTIVE:['PAUSED','CANCELLED'],PAUSED:['ACTIVE','CANCELLED','EXPIRED']};
      if(!next[g.status]?.includes(dto.status))throw AppException.conflict('INVALID_TRANSITION','Invalid family status transition');
      if(['CANCELLED','EXPIRED'].includes(dto.status)&&(g.balance.gt(0)||await tx.familyPayment.count({where:{groupId:id,status:'PENDING'}})))throw AppException.conflict('FAMILY_HAS_BALANCE','Resolve savings and pending payments before closing this family');
      if(dto.status==='ACTIVE'&&g.maturityDate<=new Date())throw AppException.conflict('FAMILY_MATURED','A matured group cannot resume contributions');
      const updated=await tx.familyGroup.update({where:{id},data:{status:dto.status}});
      await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_STATUS_CHANGED',entityType:'FamilyGroup',entityId:id,oldValue:{status:g.status},newValue:dto});
      await this.notify(tx,id,'Family savings status changed',`${g.name} is now ${dto.status.toLowerCase()}. ${dto.reason}`);return updated;
    });
  }

  async customerRewards(actor:CustomerActor,q:FamilyQuery){
    const where={group:{tenantId:actor.tenantId,members:{some:{customerId:actor.id,status:'ACTIVE'}}}};
    const [items,total]=await this.prisma.$transaction([this.prisma.familyReward.findMany({where,include:{group:{select:{id:true,name:true}},fulfillments:true},orderBy:{earnedAt:'desc'},...skipTake(q)}),this.prisma.familyReward.count({where})]);
    return paginate(items,total,q);
  }

  async detail(actor: Actor,id:string) {
    const group=await this.access(this.prisma,actor,id,false,true);
    const membership=actor.type==='customer'?await this.prisma.familyMember.findUniqueOrThrow({where:{groupId_customerId:{groupId:id,customerId:actor.id}}}):null;
    const historical=membership && membership.status!=='ACTIVE';
    if(historical) return { ...group, balance:undefined,goldBalance:undefined,members:[],ledger:[],rewards:[],redemptions:[],membership,
      contributions:await this.prisma.familyContribution.findMany({where:{groupId:id,memberId:membership.id},orderBy:{createdAt:'desc'},take:100}) };
    const showRewards=actor.type==='staff'||await this.config.isEnabled(actor.tenantId,'REWARDS',actor.branchId);
    const [members,contributions,ledger,rewards,redemptions,totals]=await Promise.all([
      this.prisma.familyMember.findMany({where:{groupId:id},select:{id:true,role:true,status:true,joinedAt:true,customer:{select:{fullName:true}}}}),
      this.prisma.familyContribution.findMany({where:{groupId:id},include:{member:{select:{customer:{select:{fullName:true}}}}},orderBy:{createdAt:'desc'},take:100}),
      this.prisma.familyLedgerEntry.findMany({where:{groupId:id},orderBy:{createdAt:'desc'},take:100}),
      this.prisma.familyReward.findMany({where:{groupId:id},include:{fulfillments:true},orderBy:{earnedAt:'desc'},take:100}),
      this.prisma.familyRedemption.findMany({where:{groupId:id},orderBy:{createdAt:'desc'},take:20}),
      this.prisma.familyContribution.aggregate({where:{groupId:id},_sum:{amount:true,goldWeight:true},_count:true}),
    ]);
    const saved=totals._sum.amount??new Prisma.Decimal(0);
    const milestones=(rulesOf(group.rulesSnapshot).milestones ?? []).map(x=>new Prisma.Decimal(x)).sort((a,b)=>a.comparedTo(b));
    const next=milestones.find(x=>x.gt(saved));
    // The gift a family unlocks at the next milestone, when a live milestone rule targets it.
    const nextRule=next&&showRewards?await this.prisma.familyRewardRule.findFirst({where:{planId:group.planId,enabled:true,trigger:'MILESTONE',minimumAmount:{gt:saved,lte:next},endsAt:{gte:new Date()},gift:{enabled:true}},include:{gift:{select:{name:true}}},orderBy:{minimumAmount:'asc'}}):null;
    const scheme=await this.prisma.scheme.findUnique({where:{id:rulesOf(group.rulesSnapshot).schemeId},select:{name:true}});
    return {...group,schemeName:scheme?.name??null,membership,members,contributions,ledger,rewards:showRewards?rewards:[],redemptions,totals,nextMilestone:next??null,
      reachedMilestones:milestones.filter(x=>x.lte(saved)),nextMilestoneReward:nextRule?.gift.name??null};
  }

  async invite(actor:CustomerActor,id:string,mobile?:string) {
    return this.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);const g=await this.access(tx,actor,id,INVITERS);
      if(g.status!=='ACTIVE' || g.maturityDate<=new Date()) throw AppException.conflict('FAMILY_CLOSED','Invitations are closed');
      if(await tx.familyMember.count({where:{groupId:id,status:'ACTIVE'}})>=rulesOf(g.rulesSnapshot).maxMembers) throw AppException.conflict('FAMILY_FULL','The member limit has been reached');
      const token=randomBytes(32).toString('base64url');
      const invitation=await tx.familyInvitation.create({data:{groupId:id,invitedBy:actor.id,inviteeMobile:mobile,tokenHash:hashInvite(token),expiresAt:new Date(Date.now()+72*3600000)}});
      await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_INVITED',entityType:'FamilyGroup',entityId:id,newValue:{invitationId:invitation.id}});
      if(mobile){const customer=await tx.customer.findUnique({where:{tenantId_mobile:{tenantId:actor.tenantId,mobile}}});if(customer) await this.notifications.notify(tx,{tenantId:actor.tenantId,customerId:customer.id,type:'SCHEME_UPDATE',title:'Family invitation',body:`You have been invited to join ${g.name}. Open Family Gold to accept or decline.`,data:{link:'/family'}});}
      return {id:invitation.id,token,expiresAt:invitation.expiresAt};
    });
  }

  async invitation(actor:CustomerActor,dto:AcceptInvitationDto) {
    return this.prisma.runInTransaction(async tx=>{
      const initial=await tx.familyInvitation.findUnique({where:{tokenHash:hashInvite(dto.token)}});
      if(!initial) throw AppException.notFound('Invitation');
      await lockFamily(tx,initial.groupId);
      return this.resolve(tx,actor,initial.id,dto.action);
    });
  }

  /** Mobile-targeted invitations waiting for the signed-in customer (OTP-verified mobile). */
  async pendingInvitations(actor:CustomerActor) {
    return this.prisma.familyInvitation.findMany({where:{inviteeMobile:actor.mobile,status:'INVITED',expiresAt:{gt:new Date()},group:{tenantId:actor.tenantId,status:'ACTIVE',maturityDate:{gt:new Date()}}},
      select:{id:true,expiresAt:true,createdAt:true,group:{select:{id:true,name:true,code:true,familyType:true,plan:{select:{name:true}},owner:{select:{fullName:true}}}}},orderBy:{createdAt:'desc'},take:20});
  }

  async respond(actor:CustomerActor,invitationId:string,action:'ACCEPT'|'REJECT') {
    return this.prisma.runInTransaction(async tx=>{
      const initial=await tx.familyInvitation.findFirst({where:{id:invitationId,inviteeMobile:actor.mobile}});
      if(!initial) throw AppException.notFound('Invitation');
      await lockFamily(tx,initial.groupId);
      return this.resolve(tx,actor,initial.id,action);
    });
  }

  /** Caller holds the family row lock. */
  private async resolve(tx:Tx,actor:CustomerActor,invitationId:string,action:'ACCEPT'|'REJECT'|'PREVIEW') {
    const inv=await tx.familyInvitation.findUniqueOrThrow({where:{id:invitationId},include:{group:true}});
    if(inv.group.tenantId!==actor.tenantId || (inv.inviteeMobile && inv.inviteeMobile!==actor.mobile)) throw AppException.notFound('Invitation');
    if(inv.status!=='INVITED'||inv.expiresAt<=new Date()||inv.group.status!=='ACTIVE'||inv.group.maturityDate<=new Date()) throw AppException.conflict('INVITATION_EXPIRED','This invitation is no longer available');
    if(action==='PREVIEW') return {name:inv.group.name,code:inv.group.code,terms:rulesOf(inv.group.rulesSnapshot).terms};
    if(action==='REJECT') {if(!inv.inviteeMobile) return {rejected:true};return tx.familyInvitation.update({where:{id:inv.id},data:{status:'REJECTED'}});}
    const old=await tx.familyMember.findUnique({where:{groupId_customerId:{groupId:inv.groupId,customerId:actor.id}}});
    if(old?.status==='ACTIVE') throw AppException.conflict('ALREADY_MEMBER','You are already a member');
    if(await tx.familyMember.count({where:{groupId:inv.groupId,status:'ACTIVE'}})>=rulesOf(inv.group.rulesSnapshot).maxMembers) throw AppException.conflict('FAMILY_FULL','The member limit has been reached');
    const member=await tx.familyMember.upsert({where:{groupId_customerId:{groupId:inv.groupId,customerId:actor.id}},create:{groupId:inv.groupId,customerId:actor.id},update:{status:'ACTIVE',joinedAt:new Date(),leftAt:null}});
    await tx.familyInvitation.update({where:{id:inv.id},data:{status:'ACCEPTED',acceptedBy:actor.id}});
    await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_MEMBER_JOINED',entityType:'FamilyGroup',entityId:inv.groupId,newValue:{memberId:member.id}});
    await this.notify(tx,inv.groupId,'A family member joined',`${actor.name} joined ${inv.group.name}.`);
    return {groupId:inv.groupId};
  }

  async revoke(actor:CustomerActor,id:string,invitationId:string) {return this.prisma.runInTransaction(async tx=>{await lockFamily(tx,id);await this.access(tx,actor,id,INVITERS);const result=await tx.familyInvitation.updateMany({where:{id:invitationId,groupId:id,status:'INVITED'},data:{status:'REVOKED'}});await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_INVITATION_REVOKED',entityType:'FamilyGroup',entityId:id,newValue:{invitationId}});return result;});}
  async invitations(actor:CustomerActor,id:string) {await this.access(this.prisma,actor,id,INVITERS);return this.prisma.familyInvitation.findMany({where:{groupId:id},select:{id:true,status:true,expiresAt:true,createdAt:true},orderBy:{createdAt:'desc'},take:100});}
  async rename(actor:CustomerActor,id:string,name:string) {return this.prisma.runInTransaction(async tx=>{await lockFamily(tx,id);await this.access(tx,actor,id,true);await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_RENAMED',entityType:'FamilyGroup',entityId:id,newValue:{name}});return tx.familyGroup.update({where:{id},data:{name:name.trim()}});});}
  async remove(actor:CustomerActor,id:string,memberId:string) {
    return this.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);await this.access(tx,actor,id);
      const member=await tx.familyMember.findFirst({where:{id:memberId,groupId:id,status:'ACTIVE'}});
      if(!member) throw AppException.notFound('Member');
      if(member.role==='OWNER') throw AppException.forbidden('The owner cannot leave or be removed');
      if(member.customerId!==actor.id) await this.access(tx,actor,id,true);
      if(await tx.familyRedemption.count({where:{groupId:id,status:{in:['REQUESTED','APPROVED']}}})) throw AppException.conflict('REDEMPTION_PENDING','Membership is frozen during redemption');
      await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_MEMBER_LEFT',entityType:'FamilyGroup',entityId:id,newValue:{memberId}});
      return tx.familyMember.update({where:{id:memberId},data:{status:member.customerId===actor.id?'LEFT':'REMOVED',leftAt:new Date()}});
    });
  }
  /** Owner promotes a member to manager (can invite) or back to member. */
  async setRole(actor:CustomerActor,id:string,memberId:string,role:'MEMBER'|'MANAGER') {
    return this.prisma.runInTransaction(async tx=>{
      await lockFamily(tx,id);await this.access(tx,actor,id,true);
      const member=await tx.familyMember.findFirst({where:{id:memberId,groupId:id,status:'ACTIVE'},include:{customer:{select:{fullName:true}}}});
      if(!member) throw AppException.notFound('Member');
      if(member.role==='OWNER') throw AppException.forbidden('The owner role cannot be changed');
      if(member.role===role) return member;
      const updated=await tx.familyMember.update({where:{id:memberId},data:{role}});
      await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FAMILY_MEMBER_ROLE_CHANGED',entityType:'FamilyGroup',entityId:id,oldValue:{memberId,role:member.role},newValue:{memberId,role}});
      await this.notifications.notify(tx,{tenantId:actor.tenantId,customerId:member.customerId,type:'SCHEME_UPDATE',title:'Family role updated',body:role==='MANAGER'?'You can now invite members to your family savings group.':'Your family role is now member.',data:{groupId:id,link:`/family/${id}`}});
      return updated;
    });
  }
  async notify(tx:Tx,id:string,title:string,body:string,opts:{type?:NotificationType;dedupeKey?:string;exceptCustomerId?:string}={}) {
    const group=await tx.familyGroup.findUniqueOrThrow({where:{id},include:{members:{where:{status:'ACTIVE'},select:{customerId:true}}}});
    for(const m of group.members) if(m.customerId!==opts.exceptCustomerId) await this.notifications.notify(tx,{tenantId:group.tenantId,customerId:m.customerId,type:opts.type??'SCHEME_UPDATE',title,body,dedupeKey:opts.dedupeKey,data:{groupId:id,link:`/family/${id}`}});
  }
}
