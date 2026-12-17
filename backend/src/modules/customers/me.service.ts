import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { CustomerActor } from '../../common/context/actor';
import { businessToday } from '../../common/utils/dates';
import { money, ZERO } from '../../common/utils/money';
import { removeUpload, storeUpload } from '../../common/utils/uploads';
import { AppConfigService } from '../app-config/app-config.service';
import { AuditService } from '../audit-logs/audit.service';
import { OtpService } from '../auth/otp/otp.service';
import { TokenService } from '../auth/token.service';
import { EnrollmentsService } from '../enrollments/enrollments.service';
import { GoldRatesService } from '../gold-rates/gold-rates.service';
import { anonymise } from './customers.service';
import { NotificationPreferencesDto, UpdateMeDto } from './customer.dto';

@Injectable()
export class MeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enrollments: EnrollmentsService,
    private readonly goldRates: GoldRatesService,
    private readonly otp: OtpService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly appConfig: AppConfigService,
  ) {}

  async profile(actor: CustomerActor) {
    const c = await this.prisma.customer.findFirst({
      where: { id: actor.id, tenantId: actor.tenantId },
      include: { notificationPreference: true, branch: { select: { id: true, name: true, city: true, phone: true } } },
    });
    if (!c) throw AppException.notFound('Customer');
    const { deletedAt, deletionReason, ...rest } = c;
    return rest;
  }

  async update(actor: CustomerActor, dto: UpdateMeDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.customer.findUniqueOrThrow({ where: { id: actor.id } });
      const updated = await tx.customer.update({
        where: { id: actor.id },
        data: { ...dto, ...(dto.email && { email: dto.email.toLowerCase() }) },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'CUSTOMER_UPDATED', entityType: 'Customer', entityId: actor.id,
        oldValue: { fullName: before.fullName, email: before.email, pincode: before.pincode }, newValue: dto,
      });
      return updated;
    });
  }

  async uploadPhoto(actor: CustomerActor, file: Express.Multer.File | undefined) {
    const photoUrl = await storeUpload(file, 'avatars');
    const before = await this.prisma.customer.findUniqueOrThrow({ where: { id: actor.id }, select: { photoUrl: true } });
    await this.prisma.customer.update({ where: { id: actor.id }, data: { photoUrl } });
    await removeUpload(before.photoUrl);
    return { photoUrl };
  }

  /** Everything the home screen needs in one round-trip; all figures computed server-side. */
  async dashboard(actor: CustomerActor) {
    const today = businessToday();
    const [customer, enrollments, unread, rates, offers, family] = await Promise.all([
      this.prisma.customer.findUniqueOrThrow({ where: { id: actor.id }, select: { fullName: true, photoUrl: true, customerCode: true } }),
      this.prisma.enrollment.findMany({
        where: { tenantId: actor.tenantId, customerId: actor.id, status: { in: ['PENDING_PAYMENT', 'ACTIVE', 'COMPLETED', 'MATURED'] } },
        include: { installments: true, scheme: { select: { id: true, name: true, imageUrl: true, gracePeriodDays: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where: { customerId: actor.id, readAt: null } }),
      this.goldRates.current(actor.tenantId),
      this.prisma.offer.findMany({
        where: { tenantId: actor.tenantId, status: 'ACTIVE', deletedAt: null, validFrom: { lte: new Date() }, OR: [{ validTo: null }, { validTo: { gte: new Date() } }] },
        orderBy: [{ sortOrder: 'asc' }, { validFrom: 'desc' }],
        take: 3,
      }),
      this.familySavings(actor),
    ]);

    const views = enrollments.map(({ installments, ...e }) => ({
      id: e.id,
      enrollmentNumber: e.enrollmentNumber,
      status: e.status,
      scheme: e.scheme,
      installmentAmount: e.installmentAmount,
      installmentCount: e.installmentCount,
      paidInstallments: e.paidInstallments,
      frequency: e.frequency,
      totalPaid: e.totalPaid,
      ledgerBalance: e.ledgerBalance,
      accountingMode: e.accountingMode,
      goldPurity: e.goldPurity,
      goldBalance: e.goldBalance,
      totalContribution: e.totalContribution,
      startDate: e.startDate,
      maturityDate: e.maturityDate,
      summary: this.enrollments.summary({ ...e, installments }, today),
    }));

    // The "primary" plan is the next one needing a payment, else the most recent.
    const payable = views
      .filter((v) => v.summary.nextInstallment)
      .sort((a, b) => a.summary.nextInstallment!.dueDate.localeCompare(b.summary.nextInstallment!.dueDate));
    const primary = payable[0] ?? views[0] ?? null;

    const individualSaved = money(views.reduce((s, v) => s.plus(v.ledgerBalance), ZERO));
    return {
      customer,
      // Individual and family ledgers stay separate; "combined" is a display total only.
      savings: {
        individual: individualSaved,
        family: family?.total ?? null,
        combined: family ? money(individualSaved.plus(family.total)) : individualSaved,
        familyGroups: family?.groups ?? [],
      },
      totals: {
        totalSaved: individualSaved,
        totalPaid: money(views.reduce((s, v) => s.plus(v.totalPaid), ZERO)),
        activePlans: views.filter((v) => v.status !== 'PENDING_PAYMENT').length,
        overdueCount: views.reduce((s, v) => s + v.summary.overdueCount, 0),
      },
      primary,
      enrollments: views,
      nextPayment: primary?.summary.nextInstallment ? { enrollmentId: primary.id, schemeName: primary.scheme.name, ...primary.summary.nextInstallment } : null,
      unreadNotifications: unread,
      goldRates: rates,
      offers,
    };
  }

  /** Active family memberships' shared balances, or null when family savings is switched off for this customer. */
  private async familySavings(actor: CustomerActor) {
    if (!(await this.appConfig.isEnabled(actor.tenantId, 'FAMILY_SAVINGS', actor.branchId))) return null;
    const groups = await this.prisma.familyGroup.findMany({
      where: { tenantId: actor.tenantId, status: { in: ['ACTIVE', 'PAUSED', 'COMPLETED'] }, members: { some: { customerId: actor.id, status: 'ACTIVE' } } },
      select: { id: true, name: true, code: true, balance: true, status: true },
      orderBy: { createdAt: 'desc' },
    });
    return { total: money(groups.reduce((s, g) => s.plus(g.balance), ZERO)), groups };
  }

  async preferences(actor: CustomerActor) {
    return this.prisma.notificationPreference.upsert({ where: { customerId: actor.id }, create: { customerId: actor.id }, update: {} });
  }

  async updatePreferences(actor: CustomerActor, dto: NotificationPreferencesDto) {
    return this.prisma.notificationPreference.upsert({ where: { customerId: actor.id }, create: { customerId: actor.id, ...dto }, update: dto });
  }

  // ─── Account deletion (OTP re-verified) ─────────────────────────────────

  async deletionPreview(actor: CustomerActor) {
    const [open, balance] = await Promise.all([
      this.prisma.enrollment.count({ where: { customerId: actor.id, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } } }),
      this.prisma.enrollment.aggregate({ where: { customerId: actor.id }, _sum: { ledgerBalance: true } }),
    ]);
    const savings = balance._sum.ledgerBalance ?? new Prisma.Decimal(0);
    const immediate = open === 0 && savings.isZero();
    return {
      immediate,
      openPlans: open,
      savingsBalance: savings,
      message: immediate
        ? 'Your personal details will be permanently removed. Payment records are retained as required by law.'
        : 'You have active savings. We will record your request and our team will contact you to redeem or close your plans before the account is deleted.',
    };
  }

  async sendDeletionOtp(actor: CustomerActor) {
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId }, select: { name: true } });
    const customer = await this.prisma.customer.findUniqueOrThrow({ where: { id: actor.id } });
    return this.otp.issue({ audience: 'CUSTOMER', tenantId: actor.tenantId, mobile: customer.mobile }, { brand: tenant.name, deliver: true });
  }

  async deleteAccount(actor: CustomerActor, otp: string, reason?: string) {
    const customer = await this.prisma.customer.findUniqueOrThrow({ where: { id: actor.id } });
    await this.otp.verify({ audience: 'CUSTOMER', tenantId: actor.tenantId, mobile: customer.mobile }, otp);
    const preview = await this.deletionPreview(actor);
    await this.prisma.runInTransaction(async (tx) => {
      if (preview.immediate) {
        await tx.enrollment.updateMany({ where: { customerId: actor.id, status: 'PENDING_PAYMENT' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: 'Account deleted by customer' } });
        await tx.customer.update({ where: { id: actor.id }, data: { ...anonymise(actor.id), deletionRequestedAt: new Date(), deletionReason: reason } });
      } else {
        await tx.customer.update({ where: { id: actor.id }, data: { status: 'DELETION_REQUESTED', deletionRequestedAt: new Date(), deletionReason: reason } });
      }
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: preview.immediate ? 'CUSTOMER_DELETED' : 'CUSTOMER_DELETION_REQUESTED',
        entityType: 'Customer', entityId: actor.id, newValue: { reason, immediate: preview.immediate },
      });
    });
    if (preview.immediate) await this.tokens.revokeAllFor({ customerId: actor.id });
    return { deleted: preview.immediate, requested: !preview.immediate };
  }
}
