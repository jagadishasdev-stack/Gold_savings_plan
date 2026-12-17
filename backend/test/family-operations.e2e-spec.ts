import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { buildWorld, createApp, login, prisma, World } from './fixtures';
import { StaffActor } from '../src/common/context/actor';
import { addDaysUTC, businessToday, toDateOnly } from '../src/common/utils/dates';
import { DailySnapshotService } from '../src/modules/admin/daily-snapshot.service';
import { FamilyRedemptionsService } from '../src/modules/family/family-redemptions.service';

/** Mobile invitations, admin family operations, reporting, stored snapshots and reconciliation. */
describe('Family operations, reporting and reconciliation', () => {
  let app: INestApplication, w: World;
  let admin: string, owner: string, invitee: string, sameMobileOtherTenant: string;
  let planId: string, groupId: string;
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  const yesterday = () => toDateOnly(addDaysUTC(businessToday(), -1));

  async function contribute(token: string, amount: string, key: string) {
    const p = await http().post(`/api/family/${groupId}/payments`).set(auth(token)).send({ amount, idempotencyKey: key }).expect(201);
    await http().post(`/api/family/${groupId}/payments/${p.body.data.id}/sandbox`).set(auth(token)).send({ outcome: 'success', method: 'UPI' }).expect(200);
    return p.body.data.id as string;
  }

  beforeAll(async () => {
    w = await buildWorld();
    app = await createApp();
    admin = await login(app, w.tenantA.slug, w.users.adminA.mobile, 'STAFF');
    owner = await login(app, w.tenantA.slug, w.customerA2.mobile);
    invitee = await login(app, w.tenantA.slug, w.customerA.mobile);
    sameMobileOtherTenant = await login(app, w.tenantB.slug, w.customerB.mobile);
    const plan = await http().post('/api/admin/family/plans').set(auth(admin)).send({
      schemeId: w.schemeA, name: 'Shared family gold', enabled: true, minMembers: 2, maxMembers: 4, minimumAmount: '100', maximumAmount: '20000',
      durationMonths: 12, accountingMode: 'MONEY_SAVINGS', redemptionMode: 'OWNER_ONLY', approvalPercent: 100, giftsEnabled: true,
      milestones: ['1000', '10000'], branchIds: [], terms: 'Shared savings for the family. Redeem at maturity.',
    }).expect(201);
    planId = plan.body.data.id;
    const group = await http().post('/api/family').set(auth(owner))
      .send({ planId, branchId: w.branchA2, name: 'Rao Family', familyType: 'IMMEDIATE', acceptTerms: true, planVersion: plan.body.data.updatedAt }).expect(201);
    groupId = group.body.data.id;
  });
  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('lets a mobile invitee accept in-app, isolated by tenant and single use', async () => {
    const invite = await http().post(`/api/family/${groupId}/invitations`).set(auth(owner)).send({ mobile: w.customerA.mobile }).expect(201);
    const pending = await http().get('/api/family/invitations/pending').set(auth(invitee)).expect(200);
    expect(pending.body.data).toHaveLength(1);
    expect(pending.body.data[0].group.name).toBe('Rao Family');
    expect(pending.body.data[0].token).toBeUndefined();
    // Same mobile number in another tenant sees nothing and cannot respond.
    expect((await http().get('/api/family/invitations/pending').set(auth(sameMobileOtherTenant)).expect(200)).body.data).toHaveLength(0);
    await http().post(`/api/family/invitations/${invite.body.data.id}/respond`).set(auth(sameMobileOtherTenant)).send({ action: 'ACCEPT' }).expect(404);
    // The owner is not the invitee.
    await http().post(`/api/family/invitations/${invite.body.data.id}/respond`).set(auth(owner)).send({ action: 'ACCEPT' }).expect(404);
    await http().post(`/api/family/invitations/${invite.body.data.id}/respond`).set(auth(invitee)).send({ action: 'ACCEPT' }).expect(201);
    await http().post(`/api/family/invitations/${invite.body.data.id}/respond`).set(auth(invitee)).send({ action: 'ACCEPT' }).expect(409);
    expect(await prisma.familyMember.count({ where: { groupId, status: 'ACTIVE' } })).toBe(2);
    expect((await http().get('/api/family/invitations/pending').set(auth(invitee)).expect(200)).body.data).toHaveLength(0);
  });

  it('attributes per-contribution rewards and notifies payer and family separately', async () => {
    const gift = await http().post('/api/admin/family/gifts').set(auth(admin)).send({
      name: 'Silver coin', description: 'A silver coin', type: 'PHYSICAL_GIFT', value: '500', stock: 10, allowBackorder: false, enabled: true, terms: 'Collect in store',
    }).expect(201);
    await http().post('/api/admin/family/rules').set(auth(admin)).send({
      planId, giftId: gift.body.data.id, name: 'Contribution gift', trigger: 'CONTRIBUTION', minimumAmount: '2000', requiredContributions: 1, requiredMembers: 2,
      consecutiveMonths: 1, startsAt: new Date(Date.now() - 86400000).toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), enabled: true,
    }).expect(201);
    await http().post('/api/admin/family/rules').set(auth(admin)).send({
      planId, giftId: gift.body.data.id, name: 'Ten thousand milestone', trigger: 'MILESTONE', minimumAmount: '10000', requiredContributions: 1, requiredMembers: 1,
      consecutiveMonths: 1, startsAt: new Date(Date.now() - 86400000).toISOString(), endsAt: new Date(Date.now() + 86400000).toISOString(), enabled: true,
    }).expect(201);

    await contribute(owner, '1000', 'owner-ops-1');
    await contribute(invitee, '2500', 'invitee-ops-1');

    const inviteeMember = await prisma.familyMember.findUniqueOrThrow({ where: { groupId_customerId: { groupId, customerId: w.customerA.id } } });
    const rewards = await prisma.familyReward.findMany({ where: { groupId } });
    expect(rewards).toHaveLength(1);
    expect(rewards[0].memberId).toBe(inviteeMember.id);

    const payerNote = await prisma.notification.findFirstOrThrow({ where: { customerId: w.customerA.id, title: 'Contribution successful' } });
    expect(payerNote.type).toBe('PAYMENT_SUCCESS');
    expect(await prisma.notification.count({ where: { customerId: w.customerA.id, title: 'Family contribution received', body: { contains: 'Customer CA1' } } })).toBe(0);
    expect(await prisma.notification.count({ where: { customerId: w.customerA2.id, title: 'Family contribution received', body: { contains: 'Customer CA1' } } })).toBe(1);

    const detail = await http().get(`/api/family/${groupId}`).set(auth(invitee)).expect(200);
    expect(detail.body.data.reachedMilestones).toEqual(['1000']);
    expect(detail.body.data.nextMilestone).toBe('10000');
    expect(detail.body.data.nextMilestoneReward).toBe('Silver coin');
  });

  it('lists rewards, contributions, redemptions, audit and notifications across families for staff only', async () => {
    const rewards = await http().get('/api/admin/family/rewards?status=EARNED').set(auth(admin)).expect(200);
    expect(rewards.body.data.items).toHaveLength(1);
    expect(rewards.body.data.items[0].member.customer.fullName).toBe('Customer CA1');
    expect(rewards.body.data.items[0].group.code).toMatch(/^FAM-/);

    const contributions = await http().get(`/api/admin/family/contributions?search=${encodeURIComponent('Rao')}`).set(auth(admin)).expect(200);
    expect(contributions.body.data.items).toHaveLength(2);
    expect(contributions.body.data.totals.amount).toBe('3500');

    expect((await http().get('/api/admin/family/redemptions').set(auth(admin)).expect(200)).body.data.items).toHaveLength(0);
    const audit = await http().get(`/api/admin/family/${groupId}/audit`).set(auth(admin)).expect(200);
    expect(audit.body.data.map((a: { action: string }) => a.action)).toEqual(expect.arrayContaining(['FAMILY_CREATED', 'FAMILY_MEMBER_JOINED', 'FAMILY_CONTRIBUTION_VERIFIED']));
    expect((await http().get(`/api/admin/family/${groupId}/notifications`).set(auth(admin)).expect(200)).body.data.length).toBeGreaterThan(0);

    await http().get('/api/admin/family/rewards').set(auth(owner)).expect(403);
    const otherAdmin = await login(app, w.tenantB.slug, w.users.adminB.mobile, 'STAFF');
    expect((await http().get('/api/admin/family/rewards').set(auth(otherAdmin)).expect(200)).body.data.items).toHaveLength(0);
    await http().get(`/api/admin/family/${groupId}/audit`).set(auth(otherAdmin)).expect(404);
  });

  it('includes family savings in the daily summary, dashboard and customer home', async () => {
    const daily = await http().get('/api/admin/business-reports/daily').set(auth(admin)).expect(200);
    const s = daily.body.data;
    expect(s.familyCollection).toEqual({ count: 2, amount: '3500.00' });
    expect(Number(s.totalCollection)).toBe(Number(s.individualCollection.amount) + 3500);
    expect(s.family.groupsCreated).toBe(1);
    expect(s.family.membersJoined).toBe(1);
    expect(s.family.rewardsEarned).toBe(1);
    // Family payments carry no method, so a method filter excludes them.
    expect((await http().get('/api/admin/business-reports/daily?method=UPI').set(auth(admin)).expect(200)).body.data.familyCollection.count).toBe(0);

    const period = await http().get('/api/admin/business-reports/period/daily').set(auth(admin)).expect(200);
    expect(period.body.data.totals.familyCollections).toEqual({ count: 2, amount: '3500.00' });

    const overview = await http().get('/api/admin/dashboard/overview').set(auth(admin)).expect(200);
    expect(overview.body.data.family).toMatchObject({ activeGroups: 1, totalBalance: '3500.00', pendingRewards: 1 });

    const home = await http().get('/api/me/dashboard').set(auth(invitee)).expect(200);
    expect(home.body.data.savings.family).toBe('3500');
    expect(home.body.data.savings.combined).toBe(String(Number(home.body.data.savings.individual) + 3500));
  });

  it('stores immutable daily snapshots only for closed days and tenant-wide staff', async () => {
    await http().post(`/api/admin/business-reports/snapshots/${toDateOnly(businessToday())}`).set(auth(admin)).expect(400);
    const day = yesterday();
    const first = await http().post(`/api/admin/business-reports/snapshots/${day}`).set(auth(admin)).expect(201);
    expect(first.body.data.created).toBe(true);
    const again = await http().post(`/api/admin/business-reports/snapshots/${day}`).set(auth(admin)).expect(201);
    expect(again.body.data.created).toBe(false);
    expect(again.body.data.generatedAt).toBe(first.body.data.generatedAt);

    const stored = await http().get(`/api/admin/business-reports/snapshots/${day}`).set(auth(admin)).expect(200);
    expect(stored.body.data.summary.period).toEqual({ from: day, to: day });
    const list = await http().get('/api/admin/business-reports/snapshots').set(auth(admin)).expect(200);
    expect(list.body.data.items.map((x: { reportDate: string }) => x.reportDate)).toContain(day);
    const csv = await http().get(`/api/admin/business-reports/snapshots/${day}/export?format=csv`).set(auth(admin)).expect(200);
    expect(csv.text).toContain('Family collection');

    const snapshots = app.get(DailySnapshotService);
    const branchStaff = { type: 'staff', id: w.users.staffA1.id, tenantId: w.tenantA.id, branchId: w.branchA1, permissions: new Set(['reports.read']) } as unknown as StaffActor;
    await expect(snapshots.list(branchStaff, { page: 1, limit: 20 })).rejects.toThrow();
    // The nightly backfill skips days already stored.
    const before = await prisma.dailyReportSnapshot.count({ where: { tenantId: w.tenantA.id } });
    await snapshots.backfill(1);
    expect(await prisma.dailyReportSnapshot.count({ where: { tenantId: w.tenantA.id } })).toBe(before);
    const otherAdmin = await login(app, w.tenantB.slug, w.users.adminB.mobile, 'STAFF');
    // The backfill also stored tenant B's own day; tenant B never sees tenant A's snapshot.
    const own = await http().get(`/api/admin/business-reports/snapshots/${day}`).set(auth(otherAdmin)).expect(200);
    expect(own.body.data.generatedBy).toBe('system');
    expect(stored.body.data.generatedBy).toBe(w.users.adminA.id);
  });

  it('reconciles payments, ledger, enrollments and family totals without modifying records', async () => {
    const summary = await http().get('/api/admin/reconciliation').set(auth(admin)).expect(200);
    expect(summary.body.data.individual.matches).toBe(true);
    expect(summary.body.data.family).toMatchObject({ captureTotal: '3500.00', contributionTotal: '3500.00', ledgerTotal: '3500.00', cachedBalance: '3500.00', matches: true });

    const enrollment = await prisma.enrollment.create({
      data: {
        tenantId: w.tenantA.id, branchId: w.branchA1, customerId: w.customerA.id, schemeId: w.schemeA, enrollmentNumber: 'RECON-1', status: 'ACTIVE',
        frequency: 'MONTHLY', installmentAmount: '5000', installmentCount: 3, totalContribution: '15000', totalPaid: '5000',
        startDate: new Date(), maturityDate: new Date(), redeemByDate: new Date(), termsVersion: 1, termsSnapshot: {}, benefitsSnapshot: [], termsAcceptedAt: new Date(),
      },
    });
    const rows = await http().get('/api/admin/reconciliation/enrollments?onlyDiscrepancies=true').set(auth(admin)).expect(200);
    expect(rows.body.data.items.map((r: { enrollmentNumber: string }) => r.enrollmentNumber)).toEqual(['RECON-1']);
    expect(rows.body.data.items[0]).toMatchObject({ paymentTotal: '0.00', ledgerContributions: '0.00', totalPaid: '5000.00', matches: false });
    expect((await http().get('/api/admin/reconciliation').set(auth(admin)).expect(200)).body.data.individual.matches).toBe(false);
    expect((await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollment.id } })).totalPaid.toString()).toBe('5000');
    await http().get('/api/admin/reconciliation').set(auth(owner)).expect(403);
  });

  it('sends one maturity-approaching reminder per member', async () => {
    await prisma.familyGroup.update({ where: { id: groupId }, data: { maturityDate: new Date(Date.now() + 3 * 86400000) } });
    const service = app.get(FamilyRedemptionsService);
    await service.maturityReminders(new Date());
    await service.maturityReminders(new Date());
    expect(await prisma.notification.count({ where: { title: 'Family savings maturing soon', type: 'MATURITY_REMINDER' } })).toBe(2);
  });

  it('completes matured groups once, audits it and stops contributions', async () => {
    const service = app.get(FamilyRedemptionsService);
    expect(await service.matureDue(new Date())).toBe(0);
    await prisma.familyGroup.update({ where: { id: groupId }, data: { maturityDate: new Date(Date.now() - 60000) } });
    expect(await service.matureDue(new Date())).toBe(1);
    expect(await service.matureDue(new Date())).toBe(0);
    expect((await prisma.familyGroup.findUniqueOrThrow({ where: { id: groupId } })).status).toBe('COMPLETED');
    expect(await prisma.auditLog.count({ where: { action: 'FAMILY_MATURED', entityId: groupId } })).toBe(1);
    expect(await prisma.notification.count({ where: { title: 'Family savings completed' } })).toBe(2);
    const res = await http().post(`/api/family/${groupId}/payments`).set(auth(owner)).send({ amount: '500', idempotencyKey: 'after-maturity' }).expect(409);
    expect(res.body.code).toBe('FAMILY_CLOSED');
  });
});
