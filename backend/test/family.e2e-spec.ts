import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World } from './fixtures';
import { PAYMENT_GATEWAY } from '../src/modules/payments/gateways/payment-gateway';
import { SandboxGateway } from '../src/modules/payments/gateways/sandbox.gateway';
import { WebhookService } from '../src/modules/payments/webhook.service';
import { AppConfigService } from '../src/modules/app-config/app-config.service';

describe('Family savings integrity',()=>{
  let app:INestApplication,w:World,admin:string,owner:string,member:string,other:string,staff:string,planId:string,groupId:string,ruleId:string;
  const auth=(token:string)=>({Authorization:`Bearer ${token}`});const http=()=>request(app.getHttpServer());
  beforeAll(async()=>{w=await buildWorld();app=await createApp();admin=await login(app,w.tenantA.slug,w.users.adminA.mobile,'STAFF');owner=await login(app,w.tenantA.slug,w.customerA.mobile);member=await login(app,w.tenantA.slug,w.customerA2.mobile);other=await login(app,w.tenantB.slug,w.customerB.mobile);staff=await login(app,w.tenantA.slug,w.users.staffA2.mobile,'STAFF');});
  afterAll(async()=>{await app?.close();await prisma.$disconnect();});
  it('creates configurable plans with tenant and permission checks',async()=>{
    const data={schemeId:w.schemeA,name:'Family shared gold',enabled:true,minMembers:2,maxMembers:2,minimumAmount:'100',maximumAmount:'10000',durationMonths:12,accountingMode:'MONEY_SAVINGS',redemptionMode:'ALL_MEMBERS',approvalPercent:100,giftsEnabled:true,milestones:['1000','5000'],branchIds:[w.branchA1],terms:'Contributions are shared family savings. Redemption at maturity.'};
    await http().post('/api/admin/family/plans').set(auth(owner)).send(data).expect(403);
    await http().post('/api/admin/family/plans').set(auth(staff)).send(data).expect(403);
    await http().post('/api/admin/family/plans').set(auth(admin)).send({...data,schemeId:w.schemeB}).expect(404);
    const p=await http().post('/api/admin/family/plans').set(auth(admin)).send(data).expect(201);planId=p.body.data.id;
    const g=await http().post('/api/family').set(auth(owner)).send({planId,branchId:w.branchA1,name:'Our family',familyType:'JOINT',acceptTerms:true,planVersion:p.body.data.updatedAt}).expect(201);groupId=g.body.data.id;
    expect(g.body.data.code).toMatch(/^FAM-/);
    await http().get(`/api/family/${groupId}`).set(auth(member)).expect(404);
    await http().get(`/api/family/${groupId}`).set(auth(other)).expect(404);
    await http().get(`/api/admin/family/${groupId}`).set(auth(staff)).expect(403);
  });
  it('requires authenticated single-use invitations and preserves customer identity',async()=>{
    await http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({amount:'1000',idempotencyKey:'before-members'}).expect(409);
    const invite=await http().post(`/api/family/${groupId}/invitations`).set(auth(owner)).send({mobile:w.customerA2.mobile}).expect(201);
    const token=invite.body.data.token;
    expect((await prisma.familyInvitation.findUniqueOrThrow({where:{id:invite.body.data.id}})).tokenHash).not.toBe(token);
    await http().post('/api/family/invitation').set(auth(other)).send({token,action:'ACCEPT'}).expect(404);
    await http().post('/api/family/invitation').set(auth(member)).send({token,action:'PREVIEW'}).expect(201);
    await http().post('/api/family/invitation').set(auth(member)).send({token,action:'ACCEPT'}).expect(201);
    await http().post('/api/family/invitation').set(auth(member)).send({token,action:'ACCEPT'}).expect(409);
    expect(await prisma.familyMember.count({where:{groupId}})).toBe(2);
    expect(await prisma.customer.count({where:{tenantId:w.tenantA.id,mobile:w.customerA2.mobile}})).toBe(1);
    await http().post(`/api/family/${groupId}/invitations`).set(auth(member)).send({}).expect(403);
    await http().post(`/api/family/${groupId}/invitations`).set(auth(owner)).send({}).expect(409);
  });
  it('configures monthly rewards and prevents stock over-allocation',async()=>{
    const gift=await http().post('/api/admin/family/gifts').set(auth(admin)).send({name:'Family gift',description:'A thank-you gift',type:'PHYSICAL_GIFT',value:'100',stock:1,allowBackorder:false,enabled:true,terms:'Collect at showroom'}).expect(201);
    const rule=await http().post('/api/admin/family/rules').set(auth(admin)).send({planId,giftId:gift.body.data.id,name:'Monthly savings gift',trigger:'MONTHLY',minimumAmount:'1000',requiredContributions:1,requiredMembers:2,consecutiveMonths:1,startsAt:new Date(Date.now()-86400000).toISOString(),endsAt:new Date(Date.now()+86400000).toISOString(),enabled:true}).expect(201);ruleId=rule.body.data.id;
  });
  it('applies concurrent member payments once and keeps member identity',async()=>{
    const [a,b]=await Promise.all([http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({amount:'1000',idempotencyKey:'owner-first-key'}),http().post(`/api/family/${groupId}/payments`).set(auth(member)).send({amount:'2000',idempotencyKey:'member-first-key'})]);
    expect(a.status).toBe(201);expect(b.status).toBe(201);
    const repeat=await http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({amount:'1000',idempotencyKey:'owner-first-key'}).expect(201);expect(repeat.body.data.id).toBe(a.body.data.id);
    await http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({amount:'1500',idempotencyKey:'owner-first-key'}).expect(409);
    await http().get(`/api/family/${groupId}/payments/${a.body.data.id}`).set(auth(member)).expect(404);
    await http().post(`/api/family/${groupId}/payments/${a.body.data.id}/verify`).set(auth(owner)).send({providerOrderId:a.body.data.providerOrderId,providerPaymentId:'forged',signature:'forged'}).expect(403);
    const gateway=app.get<SandboxGateway>(PAYMENT_GATEWAY),webhook=app.get(WebhookService);
    const event=(p:any)=>gateway.simulate({providerOrderId:p.providerOrderId,amountPaise:Number(p.amount)*100,currency:'INR',method:'UPI',outcome:'success'});
    const e1=event(a.body.data),e2=event(b.body.data);
    await Promise.all([webhook.handle(e1.body,e1.headers),webhook.handle(e2.body,e2.headers),webhook.handle(e1.body,e1.headers)]);
    const group=await prisma.familyGroup.findUniqueOrThrow({where:{id:groupId}});expect(group.balance.toString()).toBe('3000');
    expect(await prisma.familyContribution.count({where:{groupId}})).toBe(2);expect(await prisma.familyLedgerEntry.count({where:{groupId}})).toBe(2);
    expect(await prisma.familyReward.count({where:{groupId,ruleId}})).toBe(1);
    const detail=await http().get(`/api/family/${groupId}`).set(auth(member)).expect(200);
    expect(detail.body.data.members[0].customer.mobile).toBeUndefined();expect(detail.body.data.members[0].customer.email).toBeUndefined();
    const duplicate=event(a.body.data);await webhook.handle(duplicate.body,duplicate.headers);expect(await prisma.familyCapture.count({where:{paymentId:a.body.data.id,requiresAttention:true}})).toBe(1);
    expect((await prisma.familyGroup.findUniqueOrThrow({where:{id:groupId}})).balance.toString()).toBe('3000');
  });
  it('permits repeated same-day contributions and reconciles immutable facts',async()=>{
    const p=await http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({amount:'500',idempotencyKey:'owner-second-key'}).expect(201);
    await http().post(`/api/family/${groupId}/payments/${p.body.data.id}/sandbox`).set(auth(owner)).send({outcome:'success',method:'UPI'}).expect(200);
    const rows=await http().get('/api/admin/family/reconciliation').set(auth(admin)).expect(200);expect(rows.body.data.items[0].matches).toBe(true);
    const contribution=await prisma.familyContribution.findFirstOrThrow({where:{groupId}});
    await expect(prisma.familyContribution.update({where:{id:contribution.id},data:{amount:'1'}})).rejects.toThrow();
    await expect(prisma.familyLedgerEntry.deleteMany({where:{groupId}})).rejects.toThrow();
  });
  it('refunds duplicate captures without altering valid family savings',async()=>{
    const capture=await prisma.familyCapture.findFirstOrThrow({where:{payment:{groupId},requiresAttention:true}});
    const url=`/api/admin/family/${groupId}/captures/${capture.id}/refund`;
    await http().post(url).set(auth(admin)).send({reason:'Duplicate gateway capture'}).expect(201);
    await http().post(url).set(auth(admin)).send({reason:'Duplicate gateway capture'}).expect(409);
    expect((await prisma.familyRefund.findUniqueOrThrow({where:{captureId:capture.id}})).status).toBe('PROCESSED');
    expect((await prisma.familyGroup.findUniqueOrThrow({where:{id:groupId}})).balance.toString()).toBe('3500');
  });
  it('enforces disabled family API access',async()=>{
    const config=app.get(AppConfigService);await config.ensureDefaults(w.tenantA.id);await prisma.appFeature.update({where:{tenantId_featureKey:{tenantId:w.tenantA.id,featureKey:'FAMILY_SAVINGS'}},data:{visibility:'DISABLED'}});config.invalidate(w.tenantA.id);
    await http().get('/api/family').set(auth(owner)).expect(403);await http().get(`/api/admin/family/${groupId}`).set(auth(admin)).expect(200);
    await prisma.appFeature.update({where:{tenantId_featureKey:{tenantId:w.tenantA.id,featureKey:'FAMILY_SAVINGS'}},data:{visibility:'VISIBLE'}});config.invalidate(w.tenantA.id);
  });
  it('requires all-member consent and an invoice before one-time redemption',async()=>{
    await http().post(`/api/family/${groupId}/redemptions`).set(auth(owner)).expect(409);
    await prisma.familyGroup.update({where:{id:groupId},data:{maturityDate:new Date(Date.now()-1000)}});
    const r=await http().post(`/api/family/${groupId}/redemptions`).set(auth(owner)).expect(201);const url=`/api/admin/family/${groupId}/redemptions/${r.body.data.id}`;
    await http().post(url).set(auth(admin)).send({status:'APPROVED',notes:'Review complete'}).expect(409);
    await http().post(`/api/family/${groupId}/redemptions/${r.body.data.id}/consent`).set(auth(member)).expect(201);
    await http().post(url).set(auth(admin)).send({status:'APPROVED',notes:'All members approved'}).expect(201);
    await http().post(url).set(auth(admin)).send({status:'COMPLETED',notes:'Collected jewellery'}).expect(400);
    await http().post(url).set(auth(admin)).send({status:'COMPLETED',notes:'Collected jewellery',reference:'INV-FAMILY-1'}).expect(201);
    await http().post(url).set(auth(admin)).send({status:'COMPLETED',notes:'Collected jewellery',reference:'INV-FAMILY-1'}).expect(409);
    const check=await http().get('/api/admin/family/reconciliation').set(auth(admin)).expect(200);expect(check.body.data.items[0].matches).toBe(true);expect(check.body.data.items[0].cachedBalance).toBe('0');
  });
  it('retains departed member contributions without exposing continuing group finances',async()=>{
    const m=await prisma.familyMember.findUniqueOrThrow({where:{groupId_customerId:{groupId,customerId:w.customerA2.id}}});
    await http().post(`/api/family/${groupId}/members/${m.id}/remove`).set(auth(member)).expect(201);
    const d=await http().get(`/api/family/${groupId}`).set(auth(member)).expect(200);expect(d.body.data.balance).toBeUndefined();expect(d.body.data.contributions.length).toBe(1);expect(d.body.data.members).toEqual([]);
  });
  it('retains the quoted historical gold rate and reverses gold on refund',async()=>{
    const original=await prisma.familyPlan.findUniqueOrThrow({where:{id:planId}});
    const goldPlan=await prisma.familyPlan.create({data:{tenantId:w.tenantA.id,schemeId:w.schemeA,name:'Weight savings',enabled:true,minMembers:2,maxMembers:4,minimumAmount:'100',maximumAmount:'10000',durationMonths:12,accountingMode:'GOLD_WEIGHT_ACCUMULATION',purity:'K22',redemptionMode:'OWNER_ONLY',approvalPercent:100,giftsEnabled:false,milestones:[],branchIds:[],terms:original.terms}});
    await prisma.goldRate.create({data:{tenantId:w.tenantA.id,purity:'K22',ratePerGram:'7500',effectiveFrom:new Date(Date.now()-2000),source:'Test historical rate',createdById:w.users.adminA.id}});
    const group=await http().post('/api/family').set(auth(owner)).send({planId:goldPlan.id,branchId:w.branchA1,name:'Gold weight family',familyType:'IMMEDIATE',acceptTerms:true,planVersion:goldPlan.updatedAt.toISOString()}).expect(201);const gid=group.body.data.id;
    const inv=await http().post(`/api/family/${gid}/invitations`).set(auth(owner)).send({}).expect(201);
    await http().post('/api/family/invitation').set(auth(member)).send({token:inv.body.data.token,action:'ACCEPT'}).expect(201);
    const payment=await http().post(`/api/family/${gid}/payments`).set(auth(owner)).send({amount:'5000',idempotencyKey:'gold-quote-key'}).expect(201);
    await prisma.goldRate.create({data:{tenantId:w.tenantA.id,purity:'K22',ratePerGram:'10000',effectiveFrom:new Date(),source:'New test rate',createdById:w.users.adminA.id}});
    await http().post(`/api/family/${gid}/payments/${payment.body.data.id}/sandbox`).set(auth(owner)).send({outcome:'success',method:'UPI'}).expect(200);
    const c=await prisma.familyContribution.findUniqueOrThrow({where:{paymentId:payment.body.data.id}});expect(c.goldRate?.toString()).toBe('7500');expect(c.goldWeight?.toString()).toBe('0.666666');
    const capture=await prisma.familyCapture.findFirstOrThrow({where:{paymentId:payment.body.data.id,applied:true}});
    await http().post(`/api/admin/family/${gid}/captures/${capture.id}/refund`).set(auth(admin)).send({reason:'Customer requested refund'}).expect(201);
    const final=await prisma.familyGroup.findUniqueOrThrow({where:{id:gid}});expect(final.balance.toString()).toBe('0');expect(final.goldBalance.toString()).toBe('0');
    const check=await http().get(`/api/admin/family/reconciliation?search=Gold%20weight`).set(auth(admin)).expect(200);expect(check.body.data.items[0].matches).toBe(true);
  });

});
