import { assertTestDatabase } from './test-database';
import { INestApplication } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { Prisma, PrismaClient } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { APP_CONFIG } from '../src/config/configuration';
import { ROLE_CODES, ROLE_DEFINITIONS } from '../src/common/rbac';
import { addMonthsUTC, businessToday } from '../src/common/utils/dates';

export const prisma = new PrismaClient();

export async function createApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  configureApp(app, app.get(APP_CONFIG));
  await app.init();
  return app;
}

export async function resetDb() {
  assertTestDatabase(process.env.DATABASE_URL);
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE
    notification_deliveries, push_devices, order_captures, order_checkouts,
    report_exports, notification_campaigns, app_feature_overrides, app_features, homepage_sections, banners,
    order_status_history, order_addresses, order_items, orders, inventory_movements, inventory, cart_items, carts, wishlist_items,
    product_variants, product_images, products, product_collections, product_categories,
    audit_logs, notifications, notification_preferences, support_requests, documents, app_settings, number_sequences,
    redemption_requests, ledger_adjustments, ledger_entries, payment_webhooks, payment_transactions, payment_orders, payments,
    installments, enrollments, scheme_faqs, scheme_terms, scheme_benefits, schemes, gold_rates, offers,
    sessions, otp_challenges, customer_addresses, customers, user_roles, users, role_permissions, permissions, roles, branches, tenants CASCADE`);
}

export interface World {
  tenantA: { id: string; slug: string };
  tenantB: { id: string; slug: string };
  branchA1: string;
  branchA2: string;
  schemeA: string;
  premiumSchemeA: string;
  schemeB: string;
  customerA: { id: string; mobile: string };
  customerA2: { id: string; mobile: string };
  customerB: { id: string; mobile: string };
  blockedCustomerA: { id: string; mobile: string };
  users: Record<'adminA' | 'managerA' | 'staffA1' | 'staffA2' | 'adminB', { id: string; mobile: string }>;
}

/** Two tenants with overlapping mobile numbers to prove isolation. */
export async function buildWorld(): Promise<World> {
  await resetDb();
  const roleIds = new Map<string, string>();
  for (const code of ROLE_CODES) {
    const def = ROLE_DEFINITIONS[code];
    const role = await prisma.role.create({
      data: {
        code, name: def.name, rank: def.rank,
        permissions: { create: def.permissions.map((p) => ({ permission: { connectOrCreate: { where: { code: p }, create: { code: p } } } })) },
      },
    });
    roleIds.set(code, role.id);
  }

  const tenantA = await prisma.tenant.create({ data: { slug: 'tenant-a', name: 'Tenant A Jewellers' } });
  const tenantB = await prisma.tenant.create({ data: { slug: 'tenant-b', name: 'Tenant B Jewellers' } });
  const mkBranch = (tenantId: string, code: string) =>
    prisma.branch.create({ data: { tenantId, code, name: code, address: 'Street', city: 'City', state: 'State', pincode: '560001' } });
  const a1 = await mkBranch(tenantA.id, 'A1');
  const a2 = await mkBranch(tenantA.id, 'A2');
  const b1 = await mkBranch(tenantB.id, 'B1');

  const mkUser = async (tenantId: string, mobile: string, role: string, branchId?: string) =>
    prisma.user.create({ data: { tenantId, branchId, name: `${role} ${mobile.slice(-2)}`, mobile, userRoles: { create: { roleId: roleIds.get(role)! } } } });
  const users = {
    adminA: await mkUser(tenantA.id, '9000000002', 'TENANT_ADMIN'),
    managerA: await mkUser(tenantA.id, '9000000004', 'MANAGER'),
    staffA1: await mkUser(tenantA.id, '9000000005', 'STAFF', a1.id),
    staffA2: await mkUser(tenantA.id, '9000000006', 'STAFF', a2.id),
    adminB: await mkUser(tenantB.id, '9000000002', 'TENANT_ADMIN'),
  };

  const mkScheme = (tenantId: string, code: string, extra: Partial<Prisma.SchemeUncheckedCreateInput> = {}) =>
    prisma.scheme.create({
      data: {
        tenantId, code, name: `Scheme ${code}`, description: 'Test scheme description', status: 'ACTIVE', installmentCount: 3,
        installmentAmount: new Prisma.Decimal(5000), minInstallmentAmount: new Prisma.Decimal(1000), maxInstallmentAmount: new Prisma.Decimal(50000),
        amountStep: new Prisma.Decimal(500), ...extra,
        benefits: { create: [{ type: 'BONUS_INSTALLMENT', title: 'One installment on us', value: new Prisma.Decimal(1) }] },
        terms: { create: [{ content: 'Important condition', isImportant: true }, { content: 'Other condition' }] },
      },
    });
  const schemeA = await mkScheme(tenantA.id, 'SA');
  const premiumSchemeA = await mkScheme(tenantA.id, 'PA', { allowPrematureRedemption: true, minInstallmentsForPremature: 1 });
  const schemeB = await mkScheme(tenantB.id, 'SB');

  const mkCustomer = (tenantId: string, branchId: string, mobile: string, code: string, status: 'ACTIVE' | 'BLOCKED' = 'ACTIVE') =>
    prisma.customer.create({ data: { tenantId, branchId, mobile, customerCode: code, fullName: `Customer ${code}`, status, notificationPreference: { create: {} } } });
  const customerA = await mkCustomer(tenantA.id, a1.id, '9876543210', 'CA1');
  const customerA2 = await mkCustomer(tenantA.id, a2.id, '9876543211', 'CA2');
  const blockedCustomerA = await mkCustomer(tenantA.id, a1.id, '9876543219', 'CAX', 'BLOCKED');
  // Same mobile as customerA, different tenant.
  const customerB = await mkCustomer(tenantB.id, b1.id, '9876543210', 'CB1');

  return {
    tenantA, tenantB, branchA1: a1.id, branchA2: a2.id, schemeA: schemeA.id, premiumSchemeA: premiumSchemeA.id, schemeB: schemeB.id,
    customerA, customerA2, customerB, blockedCustomerA, users,
  };
}

export async function login(app: INestApplication, store: string, mobile: string, audience: 'CUSTOMER' | 'STAFF' = 'CUSTOMER') {
  const http = request(app.getHttpServer());
  const sent = await http.post('/api/auth/send-otp').set('X-Store-Id', store).send({ mobile, audience }).expect(200);
  const otp = sent.body.data.devOtp;
  const verified = await http.post('/api/auth/verify-otp').set('X-Store-Id', store).send({ mobile, otp, audience }).expect(200);
  return verified.body.data.accessToken as string;
}

/** Creates an enrollment (via API) for the logged-in customer and returns ids. */
export async function enroll(app: INestApplication, token: string, schemeId: string, amount = '5000') {
  const http = request(app.getHttpServer());
  const scheme = await http.get(`/api/schemes/${schemeId}`).set('Authorization', `Bearer ${token}`).expect(200);
  const res = await http
    .post('/api/enrollments')
    .set('Authorization', `Bearer ${token}`)
    .send({ schemeId, installmentAmount: amount, acceptTerms: true, termsVersion: scheme.body.data.termsVersion })
    .expect(201);
  return { enrollmentId: res.body.data.enrollment.id as string, firstInstallmentId: res.body.data.firstInstallmentId as string };
}

export async function startPayment(app: INestApplication, token: string, installmentId: string, key = `k-${Math.random().toString(36).slice(2)}`) {
  const res = await request(app.getHttpServer())
    .post('/api/payments/create')
    .set('Authorization', `Bearer ${token}`)
    .set('Idempotency-Key', key)
    .send({ installmentId })
    .expect(201);
  return res.body.data as { id: string; status: string; checkout: { orderId: string } };
}

export async function payInstallment(app: INestApplication, token: string, installmentId: string, outcome: 'success' | 'failure' = 'success') {
  const payment = await startPayment(app, token, installmentId);
  const res = await request(app.getHttpServer())
    .post(`/api/payments/${payment.id}/sandbox`)
    .set('Authorization', `Bearer ${token}`)
    .send({ outcome, method: 'UPI' })
    .expect(200);
  return res.body.data;
}

/** Makes an enrollment look like it started long ago so it can mature. */
export async function backdate(enrollmentId: string, months: number) {
  const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { installments: true } });
  const start = addMonthsUTC(businessToday(), -months);
  await prisma.enrollment.update({ where: { id: enrollmentId }, data: { startDate: start, maturityDate: addMonthsUTC(start, e.installmentCount), redeemByDate: addMonthsUTC(start, e.installmentCount + 12) } });
  for (const i of e.installments) {
    await prisma.installment.update({ where: { id: i.id }, data: { dueDate: addMonthsUTC(start, i.sequence - 1) } });
  }
}
