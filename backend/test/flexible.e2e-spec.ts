import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World, enroll, payInstallment } from './fixtures';
import { MaturityService } from '../src/modules/redemptions/maturity.service';
describe('Flexible and one-time savings',()=>{
  let app:INestApplication,w:World,token:string,enrollmentId:string;
  const auth=()=>({Authorization:`Bearer ${token}`});const http=()=>request(app.getHttpServer());
  beforeAll(async()=>{w=await buildWorld();await prisma.scheme.update({where:{id:w.schemeA},data:{contributionModel:'FLEXIBLE_CONTRIBUTION',benefits:{deleteMany:{},create:{type:'PERCENT_OF_CONTRIBUTION',title:'Five percent of actual savings',value:'5'}}}});app=await createApp();token=await login(app,w.tenantA.slug,w.customerA.mobile);});
  afterAll(async()=>{await app?.close();await prisma.$disconnect();});
  it('creates only a first contribution, not a mandatory monthly schedule',async()=>{
    const e=await enroll(app,token,w.schemeA,'1000');enrollmentId=e.enrollmentId;
    expect(await prisma.installment.count({where:{enrollmentId}})).toBe(1);
    await payInstallment(app,token,e.firstInstallmentId);expect((await prisma.enrollment.findUniqueOrThrow({where:{id:enrollmentId}})).status).toBe('ACTIVE');
  });
  it('supports multiple varied same-day contributions with idempotency and no ordering restriction',async()=>{
    const [a,b]=await Promise.all([http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'1500',idempotencyKey:'flex-first-key'}),http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'2000',idempotencyKey:'flex-second-key'})]);expect(a.status).toBe(201);expect(b.status).toBe(201);
    await payInstallment(app,token,b.body.data.installmentId);await payInstallment(app,token,a.body.data.installmentId);
    const repeat=await http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'1500',idempotencyKey:'flex-first-key'}).expect(201);expect(repeat.body.data.installmentId).toBe(a.body.data.installmentId);
    await http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'1000',idempotencyKey:'flex-first-key'}).expect(409);
    const e=await prisma.enrollment.findUniqueOrThrow({where:{id:enrollmentId}});expect(e.totalPaid.toString()).toBe('4500');expect(e.status).toBe('ACTIVE');
  });
  it('keeps amount rules snapshotted and matures using actual paid principal',async()=>{
    await prisma.scheme.update({where:{id:w.schemeA},data:{minInstallmentAmount:'10000',installmentAmount:'10000'}});
    await http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'1000',idempotencyKey:'unpaid-contribution'}).expect(201);
    await prisma.enrollment.update({where:{id:enrollmentId},data:{maturityDate:new Date('2020-01-01')}});
    await app.get(MaturityService).processDue();const e=await prisma.enrollment.findUniqueOrThrow({where:{id:enrollmentId}});expect(e.status).toBe('MATURED');expect(e.benefitCredited.toString()).toBe('225');expect(e.ledgerBalance.toString()).toBe('4725');
    await http().post(`/api/enrollments/${enrollmentId}/contributions`).set(auth()).send({amount:'1000',idempotencyKey:'after-maturity-key'}).expect(409);
  });
  it('creates one payment for a one-time plan while retaining its full duration',async()=>{
    await prisma.scheme.update({where:{id:w.premiumSchemeA},data:{contributionModel:'ONE_TIME'}});
    const e=await enroll(app,token,w.premiumSchemeA,'5000');const row=await prisma.enrollment.findUniqueOrThrow({where:{id:e.enrollmentId}});expect(row.installmentCount).toBe(1);expect(row.maturityDate.getTime()-row.startDate.getTime()).toBeGreaterThan(60*86400000);
    await payInstallment(app,token,e.firstInstallmentId);expect((await prisma.enrollment.findUniqueOrThrow({where:{id:row.id}})).status).toBe('COMPLETED');
  });
});
