/**
 * Development seed data. Every person, phone number and address below is
 * fictional. Gold rates are sample values for development only.
 *
 * Financial history is written exactly the way the application writes it:
 * payment → payment transaction → installment PAID → ledger CREDIT with running
 * balance → enrollment totals, so reports and ledgers reconcile.
 *
 *   npm run db:seed          (idempotent: wipes and recreates seed tenants)
 */
import { BenefitType, EnrollmentStatus, GoldPurity, InstallmentFrequency, OrderStatus, PaymentMethod, Prisma, PrismaClient } from '@prisma/client';
import { ROLE_DEFINITIONS, ROLE_CODES } from '../src/common/rbac';
import { addDaysUTC, addMonthsUTC, businessToday } from '../src/common/utils/dates';
import { hashPassword } from '../src/common/utils/password';
import { FEATURE_CATALOG, HOMEPAGE_CATALOG } from '../src/modules/app-config/feature-catalog';
import { PricingService } from '../src/modules/commerce/pricing.service';

const prisma = new PrismaClient();
const DEV_ADMIN_PASSWORD = 'Gold@2026dev';
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

// Deterministic PRNG so the seed is reproducible.
let state = 20260929;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));

const TODAY = businessToday();
const at = (date: Date, hour = 11, minute = 0) => new Date(date.getTime() + ((hour - 5) * 60 + minute - 30) * 60_000); // IST → UTC

// ─── Sequences (mirrors SequenceService) ────────────────────────────────────
const PREFIX = { CUSTOMER: 'CUS', ENROLLMENT: 'ENR', RECEIPT: 'RCP', LEDGER: 'LED', REDEMPTION: 'RDM', ORDER: 'ORD' } as const;
const counters = new Map<string, number>();
function nextNumber(tenantId: string, key: keyof typeof PREFIX) {
  const k = `${tenantId}:${key}`;
  const n = (counters.get(k) ?? 0) + 1;
  counters.set(k, n);
  return `${PREFIX[key]}-${String(n).padStart(key === 'LEDGER' ? 8 : 6, '0')}`;
}
async function persistCounters() {
  for (const [k, value] of counters) {
    const [tenantId, key] = k.split(':');
    await prisma.numberSequence.upsert({ where: { tenantId_key: { tenantId, key } }, create: { tenantId, key, value }, update: { value } });
  }
}

// ─── Reference data ─────────────────────────────────────────────────────────
const FIRST = ['Ananya', 'Rahul', 'Meera', 'Karthik', 'Divya', 'Suresh', 'Lakshmi', 'Arjun', 'Kavya', 'Vikram', 'Priya', 'Naveen', 'Shalini', 'Harish', 'Deepa', 'Manoj', 'Sowmya', 'Ravi', 'Pooja', 'Ganesh', 'Nandini', 'Prakash', 'Asha', 'Kiran', 'Rekha', 'Sunil', 'Bhavya', 'Mahesh', 'Sneha', 'Anil'];
const LAST = ['Rao', 'Sharma', 'Iyer', 'Reddy', 'Nair', 'Gowda', 'Hegde', 'Kumar', 'Shetty', 'Menon', 'Pillai', 'Bhat', 'Murthy', 'Naidu', 'Kamath'];

const TERMS_COMMON = [
  { content: 'Installments are due on the same date every month, starting from the date of joining.', isImportant: true },
  { content: 'The scheme benefit is applicable only when every installment has been paid and the scheme has matured.', isImportant: true },
  { content: 'Savings can be redeemed only towards the purchase of jewellery at our showrooms. Cash refunds are not available after the first installment, except as described in the Refund Policy.', isImportant: true },
  { content: 'The jewellery purchased will be billed at the prevailing gold rate and applicable taxes on the date of purchase.', isImportant: false },
  { content: 'Payments made through the app are confirmed only after the payment gateway verifies the transaction.', isImportant: false },
  { content: 'Please redeem your savings within the redemption window stated in the scheme details.', isImportant: false },
];

const FAQ_COMMON = [
  { question: 'Can I pay an installment in advance?', answer: 'Yes. Installments are paid in order, and you may pay the next installment before its due date.' },
  { question: 'What happens if I miss an installment?', answer: 'You can pay an overdue installment at any time before maturity. The scheme benefit applies only if all installments are paid.' },
  { question: 'How do I use my savings?', answer: 'Once your plan matures, submit a redemption request in the app and visit your chosen showroom to select your jewellery.' },
  { question: 'Is my payment secure?', answer: 'Payments are processed by a regulated payment gateway. Your savings are recorded only after the gateway confirms the payment.' },
];

interface SchemeSeed {
  code: string;
  name: string;
  tagline: string;
  description: string;
  imageUrl: string;
  installmentCount: number;
  installmentAmount: string;
  min: string;
  max: string;
  step: string;
  benefits: { type: BenefitType; title: string; description: string; value: string }[];
  allowPremature?: boolean;
  minPremature?: number;
  featured?: boolean;
  status?: 'ACTIVE' | 'DRAFT';
  eligibility: string;
}

const SCHEMES: SchemeSeed[] = [
  {
    code: 'GS11', name: 'Gold Savings 11 Months', tagline: 'Pay for 11 months, we add the 12th',
    description: 'Save a fixed amount every month for 11 months. On maturity, we add an amount equal to one monthly installment to your savings, which you can use towards any gold jewellery purchase.',
    imageUrl: '/images/bangles-stack.webp', installmentCount: 11, installmentAmount: '5000', min: '1000', max: '100000', step: '500', featured: true,
    benefits: [
      { type: 'BONUS_INSTALLMENT', title: 'One installment added by us', description: 'An amount equal to one monthly installment is added at maturity.', value: '1' },
      { type: 'INFORMATIONAL', title: 'Rate on the day of purchase', description: 'Jewellery is billed at the gold rate prevailing on the day you redeem.', value: '0' },
    ],
    eligibility: 'Open to all customers aged 18 and above with a valid mobile number. One PAN is required for annual contributions above ₹2,00,000.',
  },
  {
    code: 'GS12', name: 'Gold Savings 12 Months', tagline: 'Steady monthly savings with a maturity bonus',
    description: 'A 12-month plan for customers who prefer smaller monthly amounts. A bonus of 5% of your total contribution is added at maturity towards your jewellery purchase.',
    imageUrl: '/images/classic-necklace.webp', installmentCount: 12, installmentAmount: '3000', min: '1000', max: '50000', step: '500',
    benefits: [
      { type: 'PERCENT_OF_CONTRIBUTION', title: '5% maturity bonus', description: '5% of your total contribution is added when the plan matures.', value: '5' },
    ],
    eligibility: 'Open to all customers aged 18 and above.',
  },
  {
    code: 'PGS', name: 'Premium Gold Scheme', tagline: 'For bridal and high-value purchases',
    description: 'Designed for larger purchases such as bridal jewellery. Includes one installment added by us at maturity and a 50% discount on making charges when you redeem at any of our showrooms.',
    imageUrl: '/images/hero-temple-necklace.webp', installmentCount: 11, installmentAmount: '10000', min: '10000', max: '200000', step: '1000', featured: true,
    allowPremature: true, minPremature: 6,
    benefits: [
      { type: 'BONUS_INSTALLMENT', title: 'One installment added by us', description: 'An amount equal to one monthly installment is added at maturity.', value: '1' },
      { type: 'MAKING_CHARGE_DISCOUNT', title: '50% off making charges', description: 'Applied on the jewellery invoice at redemption. Not applicable on coins and bars.', value: '50' },
    ],
    eligibility: 'Open to customers aged 18 and above. Minimum monthly installment ₹10,000. PAN required.',
  },
  {
    code: 'FG6', name: 'Festive Gold 6 Months', tagline: 'A short plan ahead of the wedding season',
    description: 'A six-month plan planned for the festive season. Currently in draft — not visible to customers.',
    imageUrl: '/images/pearl-necklace.webp', installmentCount: 6, installmentAmount: '5000', min: '2000', max: '50000', step: '1000', status: 'DRAFT',
    benefits: [{ type: 'FIXED_AMOUNT', title: '₹1,000 festive bonus', description: 'Added at maturity.', value: '1000' }],
    eligibility: 'Open to all customers.',
  },
];

const POLICIES: { kind: 'TERMS' | 'PRIVACY' | 'REFUND' | 'CANCELLATION' | 'ABOUT'; title: string; content: string }[] = [
  {
    kind: 'TERMS', title: 'Terms & Conditions',
    content: `> Development template. Replace with your legal-reviewed terms before launch.\n\n## 1. The savings scheme\nThe gold savings scheme lets you save towards a future jewellery purchase through fixed periodic installments. Each scheme's installment amount, duration, benefits and conditions are shown before you join and are recorded against your enrollment.\n\n## 2. Payments\nPayments are confirmed only after verification by our payment partner. A receipt is issued for every confirmed payment.\n\n## 3. Maturity and redemption\nYour savings mature after the scheme duration. Matured savings are redeemed towards jewellery at the prevailing gold rate on the day of purchase.\n\n## 4. Changes\nChanges to scheme terms apply only to new enrollments. Existing enrollments keep the terms accepted at the time of joining.`,
  },
  {
    kind: 'PRIVACY', title: 'Privacy Policy',
    content: `> Development template. Replace with your legal-reviewed policy before launch.\n\nWe collect your name, mobile number and, optionally, email and PIN code to operate your savings account. Payment card and bank details are handled by our payment partner and are never stored by us. You may request deletion of your account from the Profile screen; financial records are retained as required by law.`,
  },
  {
    kind: 'REFUND', title: 'Refund Policy',
    content: `> Development template. Replace with your legal-reviewed policy before launch.\n\nIf a payment is debited but not confirmed, it is reconciled automatically and either applied to your installment or refunded to the original payment method within 5–7 working days. Duplicate payments are refunded in full.`,
  },
  {
    kind: 'CANCELLATION', title: 'Cancellation Policy',
    content: `> Development template. Replace with your legal-reviewed policy before launch.\n\nAn enrollment on which no installment has been paid can be cancelled at any time. After the first payment, please contact your showroom to discuss closing your plan; scheme benefits do not apply to closed plans.`,
  },
  {
    kind: 'ABOUT', title: 'About Us',
    content: `Rajesh Jewellery Mart — inspired by you. Replace this page with your company story, heritage and certifications.`,
  },
];

// ─── Helpers that write consistent financial history ───────────────────────

interface Ctx {
  tenantId: string;
  staffIds: string[];
}

async function payInstallment(ctx: Ctx, enrollmentId: string, sequence: number, paidAt: Date, method: PaymentMethod, online: boolean) {
  const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId }, include: { scheme: { select: { name: true } } } });
  const inst = await prisma.installment.findUniqueOrThrow({ where: { enrollmentId_sequence: { enrollmentId, sequence } } });
  const receiptNumber = nextNumber(ctx.tenantId, 'RECEIPT');
  const payment = await prisma.payment.create({
    data: {
      tenantId: ctx.tenantId, branchId: e.branchId, customerId: e.customerId, enrollmentId, installmentId: inst.id, amount: inst.amount,
      status: 'SUCCESS', channel: online ? 'ONLINE' : 'COUNTER', method, provider: online ? 'sandbox' : 'counter',
      idempotencyKey: `seed-${inst.id}`, receiptNumber, paidAt, createdAt: paidAt, recordedById: online ? null : pick(ctx.staffIds),
    },
  });
  if (online) {
    const order = await prisma.paymentOrder.create({
      data: { paymentId: payment.id, provider: 'sandbox', providerOrderId: `order_seed_${payment.id.slice(0, 12)}`, amount: inst.amount, status: 'SUCCESS', expiresAt: paidAt, createdAt: paidAt },
    });
    await prisma.paymentTransaction.create({
      data: { paymentId: payment.id, orderId: order.id, provider: 'sandbox', providerReference: `pay_seed_${payment.id.slice(0, 12)}`, type: 'CHARGE', status: 'SUCCESS', amount: inst.amount, method, processedAt: paidAt, createdAt: paidAt },
    });
  } else {
    await prisma.paymentTransaction.create({
      data: { paymentId: payment.id, provider: 'counter', providerReference: `CTR-${payment.id}`, type: 'CHARGE', status: 'SUCCESS', amount: inst.amount, method, processedAt: paidAt, createdAt: paidAt },
    });
  }
  await prisma.installment.update({ where: { id: inst.id }, data: { status: 'PAID', paidAt, paymentId: payment.id } });
  const balanceAfter = e.ledgerBalance.plus(inst.amount);
  await prisma.ledgerEntry.create({
    data: {
      tenantId: ctx.tenantId, branchId: e.branchId, customerId: e.customerId, enrollmentId, installmentId: inst.id, paymentId: payment.id,
      entryNumber: nextNumber(ctx.tenantId, 'LEDGER'), type: 'INSTALLMENT_PAYMENT', direction: 'CREDIT', amount: inst.amount, balanceAfter,
      description: `Installment ${sequence} of ${e.installmentCount} · ${e.scheme.name}`, reference: receiptNumber, createdAt: paidAt,
    },
  });
  const paid = e.paidInstallments + 1;
  await prisma.enrollment.update({
    where: { id: enrollmentId },
    data: { totalPaid: e.totalPaid.plus(inst.amount), paidInstallments: paid, ledgerBalance: balanceAfter, status: paid >= e.installmentCount ? 'COMPLETED' : 'ACTIVE' },
  });
  return payment;
}

async function enroll(ctx: Ctx, args: { customerId: string; branchId: string; schemeId: string; amount: string; start: Date }) {
  const scheme = await prisma.scheme.findUniqueOrThrow({ where: { id: args.schemeId }, include: { benefits: true, terms: true } });
  const maturity = addDaysUTC(addMonthsUTC(args.start, scheme.installmentCount), scheme.maturityExtraDays);
  const amount = D(args.amount);
  return prisma.enrollment.create({
    data: {
      tenantId: ctx.tenantId, branchId: args.branchId, customerId: args.customerId, schemeId: scheme.id,
      enrollmentNumber: nextNumber(ctx.tenantId, 'ENROLLMENT'), status: 'PENDING_PAYMENT', frequency: InstallmentFrequency.MONTHLY,
      installmentAmount: amount, installmentCount: scheme.installmentCount, totalContribution: amount.mul(scheme.installmentCount),
      startDate: args.start, maturityDate: maturity, redeemByDate: addDaysUTC(maturity, scheme.redemptionWindowDays),
      termsVersion: scheme.termsVersion,
      termsSnapshot: scheme.terms.map((t) => ({ content: t.content, isImportant: t.isImportant })),
      benefitsSnapshot: scheme.benefits.map((b) => ({ type: b.type, title: b.title, description: b.description, value: b.value.toString() })),
      termsAcceptedAt: at(args.start, 10), createdAt: at(args.start, 10),
      installments: {
        create: Array.from({ length: scheme.installmentCount }, (_, i) => ({ tenantId: ctx.tenantId, sequence: i + 1, amount, dueDate: addMonthsUTC(args.start, i), createdAt: at(args.start, 10) })),
      },
    },
  });
}

/** Credit the maturity benefit and mark MATURED (mirrors MaturityService). */
async function mature(ctx: Ctx, enrollmentId: string) {
  const e = await prisma.enrollment.findUniqueOrThrow({ where: { id: enrollmentId } });
  const benefits = e.benefitsSnapshot as { type: string; value: string }[];
  const total = e.installmentAmount.mul(e.installmentCount);
  const benefit = benefits.reduce((s, b) => {
    if (b.type === 'BONUS_INSTALLMENT') return s.plus(D(b.value).mul(e.installmentAmount));
    if (b.type === 'PERCENT_OF_CONTRIBUTION') return s.plus(total.mul(b.value).div(100));
    if (b.type === 'FIXED_AMOUNT') return s.plus(b.value);
    return s;
  }, D(0)).toDecimalPlaces(2);
  const when = at(e.maturityDate, 0, 30);
  if (benefit.gt(0)) {
    await prisma.ledgerEntry.create({
      data: {
        tenantId: ctx.tenantId, branchId: e.branchId, customerId: e.customerId, enrollmentId, entryNumber: nextNumber(ctx.tenantId, 'LEDGER'),
        type: 'BENEFIT_CREDIT', direction: 'CREDIT', amount: benefit, balanceAfter: e.ledgerBalance.plus(benefit), description: 'Scheme maturity benefit',
        reference: `BEN-${e.enrollmentNumber}`, createdAt: when,
      },
    });
  }
  await prisma.enrollment.update({ where: { id: enrollmentId }, data: { status: 'MATURED', maturedAt: when, benefitCredited: benefit, ledgerBalance: e.ledgerBalance.plus(benefit) } });
}

// ─── Seed ───────────────────────────────────────────────────────────────────

async function wipe() {
  // TRUNCATE does not fire the row-level append-only triggers; this resets a development database only.
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE
    report_exports, notification_campaigns, app_feature_overrides, app_features, homepage_sections, banners,
    order_status_history, order_addresses, order_items, orders, inventory_movements, inventory, cart_items, carts, wishlist_items,
    product_variants, product_images, products, product_collections, product_categories,
    audit_logs, notifications, notification_preferences, support_requests, documents, app_settings, number_sequences,
    redemption_requests, ledger_adjustments, ledger_entries, payment_webhooks, payment_transactions, payment_orders, payments,
    installments, enrollments, scheme_faqs, scheme_terms, scheme_benefits, schemes, gold_rates, offers,
    sessions, otp_challenges, customer_addresses, customers, user_roles, users, role_permissions, permissions, roles, branches, tenants CASCADE`);
}

async function seedRbac() {
  const permissionCodes = [...new Set(Object.values(ROLE_DEFINITIONS).flatMap((r) => r.permissions))];
  const perms = new Map<string, string>();
  for (const code of permissionCodes) {
    const p = await prisma.permission.create({ data: { code, description: code.replace('.', ': ').replace('_', ' ') } });
    perms.set(code, p.id);
  }
  const roles = new Map<string, string>();
  for (const code of ROLE_CODES) {
    const def = ROLE_DEFINITIONS[code];
    const role = await prisma.role.create({
      data: { code, name: def.name, description: def.description, rank: def.rank, permissions: { create: def.permissions.map((p) => ({ permissionId: perms.get(p)! })) } },
    });
    roles.set(code, role.id);
  }
  return roles;
}

async function main() {
  console.log('Seeding development data…');
  await wipe();
  const roles = await seedRbac();

  // Platform operator
  await prisma.user.create({
    data: { name: 'Platform Admin', mobile: '9000000001', email: 'platform@example.com', username: 'platform', passwordHash: await hashPassword(DEV_ADMIN_PASSWORD), userRoles: { create: { roleId: roles.get('SUPER_ADMIN')! } } },
  });

  // ── Tenant 1: Rajesh Jewellery Mart (slug kept as premium-jewellers for existing clients) ──
  const tenant = await prisma.tenant.create({
    data: {
      slug: 'premium-jewellers', name: 'Rajesh Jewellery Mart', legalName: 'Rajesh Jewellery Mart',
      tagline: 'inspired by you', logoUrl: '/brand/rajesh-mark.png', logoLightUrl: '/brand/rajesh-mark-light.png', primaryColor: '#8A0405', secondaryColor: '#1C1917', themeId: 'ivory',
      supportPhone: '+91 80000 00000', whatsappNumber: '+91 80000 00001', supportEmail: 'care@premiumjewellers.example',
      websiteUrl: 'https://premiumjewellers.example', address: '12, Jewellers Street, Bengaluru 560002',
      socialLinks: { instagram: 'https://instagram.com/premiumjewellers.example', facebook: 'https://facebook.com/premiumjewellers.example', youtube: 'https://youtube.com/@premiumjewellers.example' },
    },
  });
  const t = tenant.id;

  const branchData = [
    { code: 'BLR', name: 'Bangalore — Jayanagar', address: '45, 11th Main Road, 4th Block, Jayanagar', city: 'Bengaluru', pincode: '560011', phone: '+91 80000 00011' },
    { code: 'HSR', name: 'Hosur', address: '8, Bagalur Road, Near Bus Stand', city: 'Hosur', pincode: '635109', phone: '+91 80000 00012', state: 'Tamil Nadu' },
    { code: 'KNK', name: 'Kanakapura', address: '21, MG Road, Kanakapura Town', city: 'Kanakapura', pincode: '562117', phone: '+91 80000 00013' },
  ];
  const branches = [];
  for (const b of branchData) {
    branches.push(
      await prisma.branch.create({
        data: { tenantId: t, code: b.code, name: b.name, address: b.address, city: b.city, state: b.state ?? 'Karnataka', pincode: b.pincode, phone: b.phone, email: `${b.code.toLowerCase()}@premiumjewellers.example`, openingHours: 'Mon–Sun · 10:30 am – 8:30 pm' },
      }),
    );
  }
  const [blr, hsr, knk] = branches;

  // Every console user gets the same development password (see README). Never used outside development.
  const devPassword = await hashPassword(DEV_ADMIN_PASSWORD);
  const mkUser = (name: string, mobile: string, role: string, branchId?: string) =>
    prisma.user.create({
      data: {
        tenantId: t, branchId, name, mobile, email: `${name.split(' ')[0].toLowerCase()}@premiumjewellers.example`, username: name.split(' ')[0].toLowerCase(),
        passwordHash: devPassword, passwordChangedAt: new Date(), userRoles: { create: { roleId: roles.get(role)! } },
      },
    });
  const owner = await mkUser('Rajesh Kumar', '9000000002', 'TENANT_ADMIN');
  const blrAdmin = await mkUser('Sunita Hegde', '9000000003', 'BRANCH_ADMIN', blr.id);
  const manager = await mkUser('Farhan Ali', '9000000004', 'MANAGER');
  const staff = await mkUser('Deepak Gowda', '9000000005', 'STAFF', hsr.id);
  const ctx: Ctx = { tenantId: t, staffIds: [blrAdmin.id, staff.id, manager.id] };

  // Schemes
  const schemes: Record<string, string> = {};
  for (const [i, s] of SCHEMES.entries()) {
    const created = await prisma.scheme.create({
      data: {
        tenantId: t, code: s.code, name: s.name, tagline: s.tagline, description: s.description, imageUrl: s.imageUrl, status: s.status ?? 'ACTIVE',
        frequency: 'MONTHLY', installmentCount: s.installmentCount, installmentAmount: D(s.installmentAmount), minInstallmentAmount: D(s.min),
        maxInstallmentAmount: D(s.max), amountStep: D(s.step), gracePeriodDays: 7, redemptionWindowDays: 365,
        allowPrematureRedemption: !!s.allowPremature, minInstallmentsForPremature: s.minPremature ?? 0, eligibility: s.eligibility,
        isFeatured: !!s.featured, sortOrder: i, createdAt: addMonthsUTC(TODAY, -18),
        benefits: { create: s.benefits.map((b, j) => ({ ...b, value: D(b.value), sortOrder: j })) },
        terms: { create: TERMS_COMMON.map((term, j) => ({ ...term, sortOrder: j })) },
        faqs: { create: FAQ_COMMON.map((f, j) => ({ ...f, sortOrder: j })) },
      },
    });
    schemes[s.code] = created.id;
  }

  // Gold rates: 90 days of history, one record per purity per day (sample values).
  let r24 = 10_950;
  for (let d = 90; d >= 0; d--) {
    r24 = Math.round(r24 + (rand() - 0.46) * 60);
    const day = at(addDaysUTC(TODAY, -d), 9, 30);
    if (day > new Date()) continue;
    const rates: [GoldPurity, number][] = [['K24', r24], ['K22', Math.round(r24 * 0.916)], ['K18', Math.round(r24 * 0.75)]];
    for (const [purity, rate] of rates) {
      await prisma.goldRate.create({ data: { tenantId: t, purity, ratePerGram: D(rate), effectiveFrom: day, source: 'Sample board rate (development seed)', createdById: manager.id, createdAt: day } });
    }
  }

  // Customers
  const demo = await prisma.customer.create({
    data: {
      tenantId: t, branchId: blr.id, customerCode: nextNumber(t, 'CUSTOMER'), fullName: 'Ananya Rao', mobile: '9876543210', email: 'ananya.rao@example.com',
      pincode: '560011', createdAt: at(addMonthsUTC(TODAY, -13), 12), notificationPreference: { create: {} },
      addresses: { create: { line1: '221, 9th Cross, Jayanagar 4th Block', city: 'Bengaluru', state: 'Karnataka', pincode: '560011' } },
    },
  });

  // Demo plan 1: Gold Savings 11 Months, 5 of 11 paid, next due in 5 days.
  const demoStart1 = addDaysUTC(addMonthsUTC(TODAY, -5), 5);
  const d1 = await enroll(ctx, { customerId: demo.id, branchId: blr.id, schemeId: schemes.GS11, amount: '5000', start: demoStart1 });
  for (let s = 1; s <= 5; s++) await payInstallment(ctx, d1.id, s, at(addDaysUTC(addMonthsUTC(demoStart1, s - 1), between(-3, 0)), between(10, 20), between(0, 59)), pick(['UPI', 'UPI', 'CARD', 'NET_BANKING'] as PaymentMethod[]), true);

  // Demo plan 2: Gold Savings 12 Months fully paid and matured → ready to redeem.
  const demoStart2 = addDaysUTC(addMonthsUTC(TODAY, -12), -10);
  const d2 = await enroll(ctx, { customerId: demo.id, branchId: blr.id, schemeId: schemes.GS12, amount: '2000', start: demoStart2 });
  for (let s = 1; s <= 12; s++) await payInstallment(ctx, d2.id, s, at(addDaysUTC(addMonthsUTC(demoStart2, s - 1), between(-2, 1)), between(10, 19)), s % 4 === 0 ? 'CASH' : 'UPI', s % 4 !== 0);
  await mature(ctx, d2.id);

  const customerIds: { id: string; branchId: string }[] = [];
  for (let i = 0; i < 46; i++) {
    const branch = pick([blr, blr, hsr, knk]);
    const created = addDaysUTC(TODAY, -between(5, 360));
    const first = FIRST[i % FIRST.length];
    const last = pick(LAST);
    const c = await prisma.customer.create({
      data: {
        tenantId: t, branchId: branch.id, customerCode: nextNumber(t, 'CUSTOMER'), fullName: `${first} ${last}`,
        mobile: `9${String(700000000 + i * 7919).padStart(9, '0')}`.slice(0, 10), email: rand() > 0.4 ? `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com` : null,
        pincode: rand() > 0.3 ? branch.pincode : null, createdAt: at(created, between(10, 19)), notificationPreference: { create: {} },
        status: i === 7 ? 'BLOCKED' : i === 13 ? 'INACTIVE' : 'ACTIVE',
      },
    });
    customerIds.push({ id: c.id, branchId: branch.id });
  }

  // Enrollments with realistic payment behaviour.
  const active = customerIds.filter((_, i) => i !== 7 && i !== 13);
  let redeemedDone = 0;
  let requested = 0;
  for (const [i, c] of active.entries()) {
    const code = pick(['GS11', 'GS11', 'GS12', 'PGS']);
    const scheme = SCHEMES.find((s) => s.code === code)!;
    const amount = code === 'PGS' ? pick(['10000', '15000', '25000']) : code === 'GS11' ? pick(['2000', '3000', '5000', '5000', '10000']) : pick(['1000', '2000', '3000']);
    const monthsAgo = between(0, scheme.installmentCount + 2);
    const start = addDaysUTC(addMonthsUTC(TODAY, -monthsAgo), between(-12, 12));
    if (start > TODAY) continue;
    const e = await enroll(ctx, { customerId: c.id, branchId: c.branchId, schemeId: schemes[code], amount, start });
    const dueCount = Math.min(scheme.installmentCount, monthsAgo + 1);
    const behaviour = rand();
    const payCount = behaviour < 0.7 ? dueCount : behaviour < 0.9 ? Math.max(0, dueCount - 1) : Math.max(0, dueCount - between(2, 3));
    for (let s = 1; s <= payCount; s++) {
      const due = addMonthsUTC(start, s - 1);
      const paidDay = addDaysUTC(due, between(-4, 6));
      const paidAt = at(paidDay > TODAY ? TODAY : paidDay, between(10, 19), between(0, 59));
      if (paidAt > new Date()) continue;
      await payInstallment(ctx, e.id, s, paidAt, pick(['UPI', 'UPI', 'UPI', 'CARD', 'NET_BANKING', 'CASH'] as PaymentMethod[]), rand() > 0.25);
    }
    const fresh = await prisma.enrollment.findUniqueOrThrow({ where: { id: e.id } });
    if (fresh.status === 'COMPLETED' && fresh.maturityDate <= TODAY) {
      await mature(ctx, e.id);
      const matured = await prisma.enrollment.findUniqueOrThrow({ where: { id: e.id } });
      if (redeemedDone < 3 && i % 2 === 0) {
        // Completed redemption
        const when = at(addDaysUTC(matured.maturityDate, between(2, 20)), 16);
        if (when < new Date()) {
          const reqNo = nextNumber(t, 'REDEMPTION');
          const entry = await prisma.ledgerEntry.create({
            data: {
              tenantId: t, branchId: matured.branchId, customerId: matured.customerId, enrollmentId: matured.id, entryNumber: nextNumber(t, 'LEDGER'),
              type: 'REDEMPTION', direction: 'DEBIT', amount: matured.ledgerBalance, balanceAfter: D(0),
              description: `Redeemed against jewellery purchase · Invoice INV-${between(10000, 99999)}`, reference: reqNo, createdById: blrAdmin.id, createdAt: when,
            },
          });
          await prisma.enrollment.update({ where: { id: matured.id }, data: { status: 'REDEEMED', redeemedAt: when, ledgerBalance: D(0) } });
          await prisma.redemptionRequest.create({
            data: {
              tenantId: t, branchId: matured.branchId, preferredBranchId: matured.branchId, customerId: matured.customerId, enrollmentId: matured.id, requestNumber: reqNo,
              status: 'COMPLETED', totalContribution: matured.totalPaid, benefitAmount: matured.benefitCredited, eligibleAmount: matured.ledgerBalance,
              reviewedById: blrAdmin.id, reviewedAt: when, completedAt: when, invoiceReference: entry.description.split('Invoice ')[1], ledgerEntryId: entry.id, createdAt: addDaysUTC(when, -2),
            },
          });
          redeemedDone++;
        }
      } else if (requested < 2) {
        await prisma.redemptionRequest.create({
          data: {
            tenantId: t, branchId: matured.branchId, preferredBranchId: matured.branchId, customerId: matured.customerId, enrollmentId: matured.id,
            requestNumber: nextNumber(t, 'REDEMPTION'), status: requested === 0 ? 'REQUESTED' : 'UNDER_REVIEW', totalContribution: matured.totalPaid,
            benefitAmount: matured.benefitCredited, eligibleAmount: matured.ledgerBalance, preferredDate: addDaysUTC(TODAY, 4), customerNotes: 'Looking for a pair of bangles.',
            createdAt: at(addDaysUTC(TODAY, -1), 18),
          },
        });
        requested++;
      }
    }
  }

  // One failed online attempt and one pending counter adjustment for the admin queue.
  const someEnrollment = await prisma.enrollment.findFirst({ where: { tenantId: t, status: 'ACTIVE', customerId: { not: demo.id } }, include: { installments: { where: { status: 'PENDING' }, orderBy: { sequence: 'asc' }, take: 1 } } });
  if (someEnrollment?.installments[0]) {
    const inst = someEnrollment.installments[0];
    await prisma.payment.create({
      data: {
        tenantId: t, branchId: someEnrollment.branchId, customerId: someEnrollment.customerId, enrollmentId: someEnrollment.id, installmentId: inst.id, amount: inst.amount,
        status: 'FAILED', channel: 'ONLINE', method: 'CARD', provider: 'sandbox', idempotencyKey: `seed-failed-${inst.id}`, failureCode: 'BAD_REQUEST_ERROR',
        failureReason: 'Payment was declined by the bank', createdAt: at(addDaysUTC(TODAY, -1), 20),
      },
    });
    await prisma.ledgerAdjustment.create({
      data: { tenantId: t, enrollmentId: someEnrollment.id, direction: 'CREDIT', amount: D('250.00'), reason: 'Goodwill credit approved by showroom manager for delayed receipt issue', requestedById: staff.id },
    });
  }

  // Offers
  const offers = [
    { title: 'Bridal Collection Preview', subtitle: 'Private viewing for scheme members', description: 'Scheme members are invited to a private preview of our new bridal collection at the Jayanagar showroom. Book your slot with our team.', imageUrl: '/images/bridal-portrait.webp', ctaLabel: 'Contact showroom', ctaUrl: '/profile/contact' },
    { title: 'Bangles Festival', subtitle: 'New designs in 22K', description: 'Discover more than 300 new bangle designs in 22K gold across all our showrooms this month.', imageUrl: '/images/bangles-box.webp', ctaLabel: 'Explore schemes', ctaUrl: '/schemes' },
    { title: 'Heritage Temple Jewellery', subtitle: 'Handcrafted by our karigars', description: 'A curated range of temple jewellery handcrafted in our own workshops, available for redemption against matured savings.', imageUrl: '/images/showroom-display.webp' },
  ];
  for (const [i, o] of offers.entries()) {
    await prisma.offer.create({ data: { tenantId: t, ...o, status: 'ACTIVE', sortOrder: i, validFrom: addDaysUTC(TODAY, -10), validTo: addDaysUTC(TODAY, 45) } });
  }

  // Demo customer notifications
  const notes: { type: any; title: string; body: string; readAt?: Date; created: Date }[] = [
    { type: 'PAYMENT_REMINDER', title: 'Upcoming installment', body: 'Installment 6 of Gold Savings 11 Months (₹5,000) is due in 5 days.', created: at(TODAY, 10) },
    { type: 'MATURITY_REMINDER', title: 'Your savings have matured', body: 'Your Gold Savings 12 Months plan has matured. Redeem it towards your next jewellery purchase.', created: at(addDaysUTC(TODAY, -10), 0, 35) },
    { type: 'OFFER', title: 'Bridal Collection Preview', body: 'Scheme members are invited to a private preview of our new bridal collection.', created: at(addDaysUTC(TODAY, -3), 12), readAt: at(addDaysUTC(TODAY, -2), 9) },
    { type: 'PAYMENT_SUCCESS', title: 'Payment received', body: 'We received ₹5,000 for installment 5 of Gold Savings 11 Months.', created: at(addDaysUTC(TODAY, -26), 18), readAt: at(addDaysUTC(TODAY, -26), 19) },
  ];
  for (const n of notes) {
    await prisma.notification.create({ data: { tenantId: t, customerId: demo.id, type: n.type, title: n.title, body: n.body, readAt: n.readAt, createdAt: n.created } });
  }

  for (const p of POLICIES) {
    await prisma.document.create({ data: { tenantId: t, kind: p.kind, title: p.title, content: p.content, version: 1, publishedAt: addMonthsUTC(TODAY, -6) } });
  }
  await prisma.appSetting.createMany({
    data: [
      { tenantId: t, key: 'payment_methods', value: ['UPI', 'CARD', 'NET_BANKING'] },
      { tenantId: t, key: 'features', value: { redemptionRequests: true, counterPayments: true } },
      { tenantId: t, key: 'payment_reminder_days', value: [3, 0] },
      { tenantId: t, key: 'shop_label', value: 'Shop' },
      { tenantId: t, key: 'currency', value: 'INR' },
      { tenantId: t, key: 'default_branch_id', value: blr.id },
      { tenantId: t, key: 'admin_idle_timeout_minutes', value: 30 },
    ],
  });
  await seedAppControl(t, hsr.id);
  await seedCommerce(t, { blr: blr.id, hsr: hsr.id, knk: knk.id }, demo.id, customerIds, [blrAdmin, manager, staff]);
  await prisma.auditLog.create({ data: { tenantId: t, actorType: 'SYSTEM', actorName: 'seed', action: 'SEED_COMPLETED', entityType: 'Tenant', entityId: t } });

  // ── Tenant 2: used to demonstrate tenant isolation ──
  const other = await prisma.tenant.create({ data: { slug: 'heritage-gold', name: 'Heritage Gold House', primaryColor: '#A67C52', supportPhone: '+91 90000 00000' } });
  const otherBranch = await prisma.branch.create({ data: { tenantId: other.id, code: 'MYS', name: 'Mysuru', address: '3, Sayyaji Rao Road', city: 'Mysuru', state: 'Karnataka', pincode: '570001' } });
  await prisma.user.create({ data: { tenantId: other.id, name: 'Heritage Admin', mobile: '9000000002', userRoles: { create: { roleId: roles.get('TENANT_ADMIN')! } } } });
  await prisma.customer.create({ data: { tenantId: other.id, branchId: otherBranch.id, customerCode: nextNumber(other.id, 'CUSTOMER'), fullName: 'Isolation Test Customer', mobile: '9876543210', notificationPreference: { create: {} } } });
  await prisma.scheme.create({
    data: {
      tenantId: other.id, code: 'HG10', name: 'Heritage 10 Months', description: 'Scheme belonging to a different tenant.', status: 'ACTIVE', installmentCount: 10,
      installmentAmount: D(2000), minInstallmentAmount: D(1000), maxInstallmentAmount: D(20000), amountStep: D(500),
      benefits: { create: { type: 'INFORMATIONAL', title: 'Heritage benefit', value: D(0) } }, terms: { create: { content: 'Heritage terms.' } },
    },
  });

  await persistCounters();

  const counts = {
    customers: await prisma.customer.count({ where: { tenantId: t } }),
    enrollments: await prisma.enrollment.count({ where: { tenantId: t } }),
    payments: await prisma.payment.count({ where: { tenantId: t } }),
    ledgerEntries: await prisma.ledgerEntry.count({ where: { tenantId: t } }),
  };
  console.log('Seed complete', counts);
  console.log(`
  Customer app  → store "premium-jewellers", mobile 9876543210 (Ananya Rao)
  Admin console → mobile 9000000002 (Tenant Admin) · 9000000003 (Branch Admin, Bangalore)
                  9000000004 (Manager) · 9000000005 (Staff, Hosur) · 9000000001 (Platform)
                  or email rajesh@premiumjewellers.example / password ${DEV_ADMIN_PASSWORD}
  OTP codes are printed in the API console (OTP_PROVIDER=console).`);
  void owner;
}

// ─── Customer app control ───────────────────────────────────────────────────

async function seedAppControl(t: string, hosurBranchId: string) {
  await prisma.appFeature.createMany({
    data: FEATURE_CATALOG.map((f, i) => ({
      tenantId: t, featureKey: f.key, featureName: f.name, description: f.description, isCore: !!f.isCore, displayOrder: i, icon: f.icon, route: f.route, navPlacement: f.navPlacement,
    })),
  });
  await prisma.homepageSection.createMany({ data: HOMEPAGE_CATALOG.map((s, i) => ({ tenantId: t, key: s.key, title: s.title, enabled: s.enabled ?? true, sortOrder: i })) });
  // Demonstrates a branch-level override: the Hosur showroom does not sell online yet.
  const shop = await prisma.appFeature.findUniqueOrThrow({ where: { tenantId_featureKey: { tenantId: t, featureKey: 'SHOP' } } });
  await prisma.appFeatureOverride.create({ data: { tenantId: t, featureId: shop.id, branchId: hosurBranchId, visibility: 'DISABLED' } });

  const banners = [
    { name: 'Dussehra Offer', title: 'Festive gold, festive savings', subtitle: 'Up to 25% off making charges on bangles this Dussehra', imageUrl: '/images/bangles-box.webp', ctaText: 'Shop bangles', ctaLink: '/shop?category=bangles', priority: 30 },
    { name: 'Gold Savings Scheme Promotion', title: 'Pay 11, we add the 12th', subtitle: 'Start a Gold Savings plan from ₹1,000 a month', imageUrl: '/images/hero-temple-necklace.webp', ctaText: 'Explore schemes', ctaLink: '/schemes', priority: 20 },
    { name: 'New Bridal Collection', title: 'The Bridal Edit', subtitle: 'Heirloom temple jewellery, handcrafted in our workshops', imageUrl: '/images/bridal-portrait.webp', ctaText: 'View collection', ctaLink: '/shop?collection=bridal-edit', priority: 10 },
  ];
  for (const b of banners) await prisma.banner.create({ data: { tenantId: t, ...b, status: 'ACTIVE', startsAt: addDaysUTC(TODAY, -5), endsAt: addDaysUTC(TODAY, 40) } });
  await prisma.banner.create({ data: { tenantId: t, name: 'Akshaya Tritiya (draft)', title: 'Akshaya Tritiya gold coins', imageUrl: '/images/showroom-display.webp', status: 'DRAFT', priority: 5 } });
}

// ─── Ecommerce ──────────────────────────────────────────────────────────────

interface ProductSeed {
  name: string; sku: string; cat: string; sub?: string; collection?: string; metal?: 'GOLD' | 'SILVER' | 'DIAMOND'; purity: string; gross: string; net: string; stone?: string;
  mode: 'RATE_LINKED' | 'FIXED'; wastage?: string; making?: string; stones?: string; mrp?: string; offer?: string; images: string[]; stock: number; flags?: ('featured' | 'new' | 'best')[];
  branch?: 'blr' | 'hsr' | 'knk'; tags?: string[]; status?: 'DRAFT' | 'ACTIVE' | 'INACTIVE'; variants?: { name: string; sku: string; adj?: string; stock: number }[]; short: string;
}

const CATEGORIES: { name: string; children?: string[] }[] = [
  { name: 'Gold Jewellery', children: ['Necklaces', 'Haaram', 'Chains', 'Bangles', 'Bracelets', 'Rings', 'Earrings', 'Jhumka', 'Studs', 'Pendant', 'Mangalsutra'] },
  { name: 'Silver Jewellery' },
  { name: 'Diamond Jewellery' },
  { name: 'Kids Jewellery' },
  { name: 'Bridal Jewellery' },
];

const PRODUCTS: ProductSeed[] = [
  { name: 'Lakshmi Temple Necklace', sku: 'NK22-1001', cat: 'Gold Jewellery', sub: 'Necklaces', collection: 'The Bridal Edit', purity: '22K', gross: '48.600', net: '46.200', stone: '2.400', mode: 'RATE_LINKED', wastage: '12', making: '9500', stones: '4200', images: ['/images/hero-temple-necklace.webp', '/images/showroom-display.webp'], stock: 2, flags: ['featured', 'best'], tags: ['temple', 'bridal', 'antique'], short: 'Antique-finish temple necklace with Lakshmi motifs and ruby accents.' },
  { name: 'Classic Kasu Haaram', sku: 'HR22-1002', cat: 'Gold Jewellery', sub: 'Haaram', collection: 'The Bridal Edit', purity: '22K', gross: '72.300', net: '71.900', mode: 'RATE_LINKED', wastage: '10', making: '12500', images: ['/images/classic-necklace.webp'], stock: 1, flags: ['featured'], tags: ['kasu', 'long'], short: 'Traditional long haaram of hand-set Lakshmi coins.' },
  { name: 'Everyday Rope Chain 20"', sku: 'CH22-1003', cat: 'Gold Jewellery', sub: 'Chains', purity: '22K', gross: '8.100', net: '8.100', mode: 'RATE_LINKED', wastage: '6', making: '900', images: ['/images/pearl-necklace.webp'], stock: 9, flags: ['best'], tags: ['daily wear', 'chain'], short: 'A light rope chain for daily wear.' },
  { name: 'Filigree Kada Bangles (Pair)', sku: 'BG22-1004', cat: 'Gold Jewellery', sub: 'Bangles', collection: 'Heritage Craft', purity: '22K', gross: '38.500', net: '38.100', mode: 'RATE_LINKED', wastage: '9', making: '5800', images: ['/images/bangles-stack.webp', '/images/bangles-box.webp'], stock: 4, flags: ['featured', 'best'], tags: ['kada', 'pair'], short: 'Handcrafted filigree kadas, sold as a pair.',
    variants: [{ name: 'Size 2.4', sku: 'BG22-1004-24', stock: 2 }, { name: 'Size 2.6', sku: 'BG22-1004-26', stock: 1 }, { name: 'Size 2.8', sku: 'BG22-1004-28', adj: '1500', stock: 1 }] },
  { name: 'Minimal Stackable Bangles (Set of 4)', sku: 'BG22-1005', cat: 'Gold Jewellery', sub: 'Bangles', purity: '22K', gross: '24.000', net: '24.000', mode: 'RATE_LINKED', wastage: '7', making: '3200', images: ['/images/bangles-minimal.webp'], stock: 6, flags: ['new'], tags: ['stackable', 'minimal'], short: 'Four slim bangles that stack beautifully.' },
  { name: 'Peacock Jhumkas', sku: 'ER22-1006', cat: 'Gold Jewellery', sub: 'Jhumka', collection: 'Heritage Craft', purity: '22K', gross: '14.800', net: '13.900', stone: '0.900', mode: 'RATE_LINKED', wastage: '11', making: '2600', stones: '1800', images: ['/images/showroom-display.webp'], stock: 5, flags: ['new', 'featured'], tags: ['jhumka', 'peacock'], short: 'Peacock jhumkas with enamel and pearl drops.' },
  { name: 'Solitaire Gold Studs', sku: 'ST18-1007', cat: 'Gold Jewellery', sub: 'Studs', purity: '18K', gross: '3.200', net: '3.000', stone: '0.200', mode: 'RATE_LINKED', wastage: '8', making: '1400', stones: '6500', images: ['/images/pearl-necklace.webp'], stock: 8, flags: ['new'], tags: ['studs', 'office wear'], short: 'Everyday studs in 18K gold with a brilliant-cut stone.' },
  { name: 'Floral Cocktail Ring', sku: 'RG22-1008', cat: 'Gold Jewellery', sub: 'Rings', purity: '22K', gross: '6.400', net: '6.100', stone: '0.300', mode: 'RATE_LINKED', wastage: '9', making: '1100', stones: '900', images: ['/images/classic-necklace.webp'], stock: 0, tags: ['ring', 'cocktail'], short: 'A floral cocktail ring with a polished finish.',
    variants: [{ name: 'Size 12', sku: 'RG22-1008-12', stock: 0 }, { name: 'Size 14', sku: 'RG22-1008-14', stock: 0 }] },
  { name: 'Lakshmi Coin Pendant', sku: 'PD22-1009', cat: 'Gold Jewellery', sub: 'Pendant', purity: '22K', gross: '4.000', net: '4.000', mode: 'RATE_LINKED', wastage: '5', making: '600', images: ['/images/hero-temple-necklace.webp'], stock: 12, flags: ['best'], tags: ['pendant', 'coin', 'gift'], short: 'A Lakshmi coin pendant, ideal as a gift.' },
  { name: 'Black Bead Mangalsutra', sku: 'MS22-1010', cat: 'Gold Jewellery', sub: 'Mangalsutra', collection: 'The Bridal Edit', purity: '22K', gross: '11.300', net: '10.600', stone: '0.700', mode: 'RATE_LINKED', wastage: '8', making: '1900', images: ['/images/bridal-portrait.webp'], stock: 3, flags: ['featured'], tags: ['mangalsutra', 'bridal'], short: 'Twin-strand black bead mangalsutra with a gold pendant.' },
  { name: 'Oxidised Silver Jhumkas', sku: 'SV925-2001', cat: 'Silver Jewellery', metal: 'SILVER', purity: '925', gross: '18.000', net: '18.000', mode: 'FIXED', mrp: '3490', offer: '2990', images: ['/images/showroom-display.webp'], stock: 15, flags: ['new'], tags: ['silver', 'oxidised'], short: 'Oxidised 925 silver jhumkas.' },
  { name: 'Silver Anklets (Pair)', sku: 'SV925-2002', cat: 'Silver Jewellery', metal: 'SILVER', purity: '925', gross: '42.000', net: '42.000', mode: 'FIXED', mrp: '6200', images: ['/images/bangles-minimal.webp'], stock: 7, tags: ['anklet', 'silver'], short: 'Classic 925 silver anklets with ghungroo.' },
  { name: 'Diamond Line Bracelet', sku: 'DM18-3001', cat: 'Diamond Jewellery', metal: 'DIAMOND', purity: '18K', gross: '9.800', net: '9.100', stone: '0.700', mode: 'FIXED', mrp: '148500', offer: '139900', images: ['/images/bangles-stack.webp'], stock: 1, flags: ['featured'], tags: ['diamond', 'bracelet'], short: 'A tennis-style bracelet set with 1.2 ct of certified diamonds.' },
  { name: 'Diamond Halo Ring', sku: 'DM18-3002', cat: 'Diamond Jewellery', metal: 'DIAMOND', purity: '18K', gross: '4.100', net: '3.700', stone: '0.400', mode: 'FIXED', mrp: '68900', images: ['/images/classic-necklace.webp'], stock: 2, flags: ['new'], tags: ['diamond', 'engagement'], short: 'Halo engagement ring with a round brilliant centre stone.' },
  { name: 'Baby Gold Bangles (Pair)', sku: 'KD22-4001', cat: 'Kids Jewellery', purity: '22K', gross: '8.000', net: '8.000', mode: 'RATE_LINKED', wastage: '6', making: '1000', images: ['/images/bangles-box.webp'], stock: 4, tags: ['kids', 'naming ceremony'], short: 'Smooth-edged gold bangles for little ones.', branch: 'blr' },
  { name: 'Bridal Choker Set', sku: 'BR22-5001', cat: 'Bridal Jewellery', collection: 'The Bridal Edit', purity: '22K', gross: '64.000', net: '61.500', stone: '2.500', mode: 'RATE_LINKED', wastage: '13', making: '15500', stones: '9800', images: ['/images/bridal-portrait.webp', '/images/hero-temple-necklace.webp'], stock: 1, flags: ['featured'], tags: ['bridal', 'choker', 'set'], short: 'Choker with matching earrings, set with kundan and rubies.' },
  { name: 'Festive Gold Coin 8g (draft)', sku: 'CN24-6001', cat: 'Gold Jewellery', purity: '24K', gross: '8.000', net: '8.000', mode: 'RATE_LINKED', wastage: '0', making: '350', images: ['/images/showroom-display.webp'], stock: 20, status: 'DRAFT', tags: ['coin'], short: '24K gold coin — launching for Akshaya Tritiya.' },
];

async function seedCommerce(t: string, branch: Record<'blr' | 'hsr' | 'knk', string>, demoId: string, customers: { id: string; branchId: string }[], staff: { id: string; name: string }[]) {
  const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const categoryId = new Map<string, string>();
  for (const [i, c] of CATEGORIES.entries()) {
    const root = await prisma.productCategory.create({ data: { tenantId: t, name: c.name, slug: slug(c.name), sortOrder: i } });
    categoryId.set(c.name, root.id);
    for (const [j, child] of (c.children ?? []).entries()) {
      const sub = await prisma.productCategory.create({ data: { tenantId: t, parentId: root.id, name: child, slug: slug(child), sortOrder: j } });
      categoryId.set(child, sub.id);
    }
  }
  const collections = new Map<string, string>();
  for (const [i, name] of ['The Bridal Edit', 'Heritage Craft'].entries()) {
    const c = await prisma.productCollection.create({
      data: { tenantId: t, name, slug: slug(name), sortOrder: i, imageUrl: i ? '/images/bangles-stack.webp' : '/images/bridal-portrait.webp', description: i ? 'Filigree, temple and enamel work by our karigars.' : 'Heirloom pieces for the wedding season.' },
    });
    collections.set(name, c.id);
  }

  const pricing = new PricingService(prisma as never);
  const rates = await pricing.currentRates(t, prisma as never);
  const products: { id: string; name: string; sku: string; price: Prisma.Decimal; purity: string; net: string; image: string; variants: { id: string; name: string; sku: string; adj: Prisma.Decimal }[] }[] = [];
  for (const [i, p] of PRODUCTS.entries()) {
    const fields = {
      pricingMode: p.mode, metal: p.metal ?? 'GOLD', purity: p.purity, netWeight: D(p.net), wastagePercent: D(p.wastage ?? 0), makingCharges: D(p.making ?? 0),
      stoneCharges: D(p.stones ?? 0), otherCharges: D(0), taxPercent: D(3), mrp: p.mrp ? D(p.mrp) : null, offerPrice: p.offer ? D(p.offer) : null,
    } as const;
    const { price, goldRate } = pricing.basePrice(fields as never, rates);
    const hasVariants = !!p.variants?.length;
    const totalStock = hasVariants ? p.variants!.reduce((n, v) => n + v.stock, 0) : p.stock;
    const product = await prisma.product.create({
      data: {
        tenantId: t, ...fields, name: p.name, sku: p.sku, shortDescription: p.short,
        description: `${p.short}\n\nEach piece is hallmarked (BIS HUID) and comes with a certificate of purity. Weights are indicative; the final invoice uses the exact weight and the gold rate on the day of billing.`,
        categoryId: p.sub ? categoryId.get(p.cat) : categoryId.get(p.cat), subcategoryId: p.sub ? categoryId.get(p.sub) : null,
        collectionId: p.collection ? collections.get(p.collection) : null, branchId: p.branch ? branch[p.branch] : null,
        grossWeight: D(p.gross), stoneWeight: p.stone ? D(p.stone) : null, finalPrice: price, goldRate: p.mode === 'RATE_LINKED' ? goldRate : null,
        tags: p.tags ?? [], isFeatured: !!p.flags?.includes('featured'), isNewArrival: !!p.flags?.includes('new'), isBestSeller: !!p.flags?.includes('best'),
        status: p.status ?? (totalStock ? 'ACTIVE' : 'OUT_OF_STOCK'), sortOrder: i, createdAt: addDaysUTC(TODAY, -(60 - i * 3)),
        images: { create: p.images.map((url, j) => ({ url, alt: p.name, sortOrder: j, isPrimary: j === 0 })) },
      },
    });
    const variants: { id: string; name: string; sku: string; adj: Prisma.Decimal }[] = [];
    if (hasVariants) {
      for (const [j, v] of p.variants!.entries()) {
        const created = await prisma.productVariant.create({ data: { productId: product.id, sku: v.sku, name: v.name, priceAdjustment: D(v.adj ?? 0), sortOrder: j } });
        await prisma.inventory.create({ data: { tenantId: t, productId: product.id, variantId: created.id, quantity: v.stock } });
        if (v.stock) await prisma.inventoryMovement.create({ data: { tenantId: t, productId: product.id, variantId: created.id, type: 'OPENING', quantity: v.stock, balanceAfter: v.stock, reason: 'Opening stock' } });
        variants.push({ id: created.id, name: v.name, sku: v.sku, adj: D(v.adj ?? 0) });
      }
    } else {
      await prisma.inventory.create({ data: { tenantId: t, productId: product.id, quantity: p.stock, lowStockThreshold: 2 } });
      if (p.stock) await prisma.inventoryMovement.create({ data: { tenantId: t, productId: product.id, type: 'OPENING', quantity: p.stock, balanceAfter: p.stock, reason: 'Opening stock' } });
    }
    products.push({ id: product.id, name: p.name, sku: p.sku, price, purity: p.purity, net: p.net, image: p.images[0], variants });
  }

  // A festive making-charge offer on bangles (applied automatically at checkout).
  await prisma.offer.create({
    data: {
      tenantId: t, title: 'Dussehra Bangle Festival', subtitle: '5% off all gold bangles', description: 'Celebrate Dussehra with 5% off every gold bangle in our online store and showrooms.',
      imageUrl: '/images/bangles-box.webp', offerType: 'FESTIVE', discountType: 'PERCENT', discountValue: D(5), applicableCategoryIds: [categoryId.get('Bangles')!],
      terms: 'Valid on gold bangles only. Cannot be combined with scheme benefits.', ctaLabel: 'Shop bangles', ctaUrl: '/shop', status: 'ACTIVE', sortOrder: 3,
      validFrom: addDaysUTC(TODAY, -5), validTo: addDaysUTC(TODAY, 25),
    },
  });

  // Orders: realistic mix over the last 30 days so the dashboard and reports have data.
  const flows: OrderStatus[][] = [
    ['PLACED', 'CONFIRMED', 'READY_FOR_PICKUP', 'DELIVERED'],
    ['PLACED', 'CONFIRMED', 'PROCESSING', 'READY_FOR_PICKUP', 'DELIVERED'],
    ['PLACED', 'CONFIRMED', 'READY_FOR_PICKUP'],
    ['PLACED', 'CONFIRMED'],
    ['PLACED'],
    ['PLACED', 'CANCELLED'],
  ];
  const buyers = [demoId, demoId, ...customers.slice(0, 14).map((c) => c.id)];
  const branchOf = new Map(customers.map((c) => [c.id, c.branchId]));
  for (const [i, customerId] of buyers.entries()) {
    const flow = i === 0 ? flows[0] : i === 1 ? flows[4] : flows[i % flows.length];
    const placed = at(addDaysUTC(TODAY, i < 2 ? -(i === 0 ? 12 : 0) : -between(0, 29)), between(10, 20), between(0, 59));
    if (placed > new Date()) continue;
    const pool = products.filter((p) => !p.sku.startsWith('CN24') && !p.sku.startsWith('RG22-1008'));
    const lines = Array.from({ length: between(1, 2) }, () => pick(pool)).filter((p, k, arr) => arr.findIndex((x) => x.id === p.id) === k);
    const items = lines.map((p) => {
      const v = p.variants.length ? p.variants[0] : null;
      const unit = p.price.plus(v?.adj ?? 0);
      const disc = p.sku.startsWith('BG22') ? unit.mul(5).div(100).toDecimalPlaces(0) : D(0);
      return { p, v, unit, disc, qty: 1 };
    });
    const subtotal = items.reduce((s, x) => s.plus(x.unit.mul(x.qty)), D(0));
    const discount = items.reduce((s, x) => s.plus(x.disc.mul(x.qty)), D(0));
    const final = flow[flow.length - 1];
    const paid = final === 'DELIVERED' || (final === 'READY_FOR_PICKUP' && i % 2 === 0);
    const orderNumber = nextNumber(t, 'ORDER');
    const order = await prisma.order.create({
      data: {
        tenantId: t, branchId: customerId === demoId ? branch.blr : branchOf.get(customerId) ?? branch.blr, customerId, orderNumber, status: final,
        paymentStatus: paid ? 'PAID' : 'PENDING', paymentMethod: paid ? pick(['UPI', 'CARD', 'CASH'] as PaymentMethod[]) : null, paymentReference: paid ? `POS-${between(100000, 999999)}` : null,
        paidAt: paid ? addDaysUTC(placed, 1) : null, fulfilment: 'PICKUP', subtotal, discountTotal: discount, total: subtotal.minus(discount),
        cancelReason: final === 'CANCELLED' ? 'Customer changed their mind' : null, placedAt: placed, createdAt: placed,
        items: {
          create: items.map((x) => ({
            productId: x.p.id, variantId: x.v?.id, name: x.p.name, sku: x.v?.sku ?? x.p.sku, variantName: x.v?.name, imageUrl: x.p.image, purity: x.p.purity, netWeight: D(x.p.net),
            unitPrice: x.unit, discount: x.disc, quantity: x.qty, lineTotal: x.unit.minus(x.disc).mul(x.qty),
          })),
        },
      },
    });
    for (const [k, st] of flow.entries()) {
      const actor = k === 0 || (st === 'CANCELLED' && i % 2) ? null : pick(staff);
      await prisma.orderStatusHistory.create({
        data: {
          orderId: order.id, fromStatus: k ? flow[k - 1] : null, toStatus: st, actorType: actor ? 'USER' : 'CUSTOMER', actorId: actor?.id ?? customerId, actorName: actor?.name ?? 'Customer',
          note: k === 0 ? 'Order placed' : st === 'CANCELLED' ? 'Customer changed their mind' : null, createdAt: addDaysUTC(placed, k),
        },
      });
    }
    for (const x of items) {
      const inv = await prisma.inventory.findFirstOrThrow({ where: { productId: x.p.id, variantId: x.v?.id ?? null } });
      if (final !== 'CANCELLED' && inv.quantity >= x.qty) {
        await prisma.inventory.update({ where: { id: inv.id }, data: { quantity: inv.quantity - x.qty } });
        await prisma.inventoryMovement.create({ data: { tenantId: t, productId: x.p.id, variantId: x.v?.id, type: 'SALE', quantity: -x.qty, balanceAfter: inv.quantity - x.qty, orderId: order.id, reason: orderNumber, createdAt: placed } });
      }
    }
  }
  // Products that sold out while seeding.
  for (const p of products) {
    const units = await prisma.inventory.aggregate({ where: { productId: p.id }, _sum: { quantity: true } });
    if (!units._sum.quantity) await prisma.product.updateMany({ where: { id: p.id, status: 'ACTIVE' }, data: { status: 'OUT_OF_STOCK' } });
  }
  await prisma.wishlistItem.createMany({ data: products.filter((p) => p.sku.startsWith('NK') || p.sku.startsWith('DM')).map((p) => ({ customerId: demoId, productId: p.id })) });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
