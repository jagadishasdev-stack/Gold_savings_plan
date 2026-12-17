import { Injectable } from '@nestjs/common';
import { Enrollment, Installment, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer, scopeOf, StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { addDaysUTC, businessToday, toDateOnly } from '../../common/utils/dates';
import { money, ZERO } from '../../common/utils/money';
import { RequestContext } from '../../common/context/request-context';
import { PERMISSIONS } from '../../common/rbac';
import { AuditService } from '../audit-logs/audit.service';
import { NotificationService } from '../notifications/notification.service';
import { SchemesService } from '../schemes/schemes.service';
import { buildSchedule, maturityDate, monetaryBenefit, progressPercent, totalContribution, validateInstallmentAmount } from '../schemes/scheme-math';
import { CreateEnrollmentDto, EnrollmentQueryDto, FlexibleContributionDto } from './dto/enrollment.dto';

type InstallmentWithPayment = Installment & {
  settledBy: { id: string; receiptNumber: string | null; method: string | null; paidAt: Date | null } | null;
};

export const OPEN_ENROLLMENT_STATUSES = ['PENDING_PAYMENT', 'ACTIVE', 'COMPLETED', 'MATURED'] as const;

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly schemes: SchemesService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
  ) {}

  /** Derived, display-ready state for an installment (overdue is date-based, never stored). */
  installmentView(i: InstallmentWithPayment | Installment, graceDays: number, today = businessToday()) {
    const overdue = (i.status === 'PENDING' || i.status === 'PROCESSING') && i.dueDate < today;
    const pastGrace = overdue && addDaysUTC(i.dueDate, graceDays) < today;
    const displayStatus = i.status === 'PAID' ? 'PAID' : i.status === 'CANCELLED' ? 'CANCELLED' : i.status === 'PROCESSING' ? 'PROCESSING' : overdue ? 'OVERDUE' : i.dueDate.getTime() === today.getTime() ? 'DUE' : 'UPCOMING';
    const settled = 'settledBy' in i ? i.settledBy : null;
    return {
      id: i.id,
      sequence: i.sequence,
      amount: i.amount,
      dueDate: toDateOnly(i.dueDate),
      status: i.status,
      displayStatus,
      isOverdue: overdue,
      isPastGrace: pastGrace,
      paidAt: i.paidAt,
      payment: settled ? { id: settled.id, receiptNumber: settled.receiptNumber, method: settled.method } : null,
    };
  }

  /** Server-side summary of an enrollment's progress and value. */
  summary(e: Enrollment & { installments: Installment[]; scheme: { gracePeriodDays: number } }, today = businessToday()) {
    const benefits = (e.benefitsSnapshot as any[]) ?? [];
    const flexible=e.contributionModel==='FLEXIBLE_CONTRIBUTION';
    const projectedBenefit = monetaryBenefit(benefits, flexible?e.totalPaid:e.installmentAmount, flexible?1:e.installmentCount);
    const pending = e.installments.filter((i) => i.status === 'PENDING' || i.status === 'PROCESSING').sort((a, b) => a.sequence - b.sequence);
    const next = pending[0];
    const overdue = flexible?[]:pending.filter((i) => i.dueDate < today);
    const remaining = money(e.totalContribution.minus(e.totalPaid));
    return {
      progressPercent: flexible?Math.max(0,Math.min(100,Math.floor((today.getTime()-e.startDate.getTime())/Math.max(1,e.maturityDate.getTime()-e.startDate.getTime())*100))):progressPercent(e.paidInstallments, e.installmentCount),
      remainingInstallments: e.installmentCount - e.paidInstallments,
      remainingAmount: remaining.isNegative() ? ZERO : remaining,
      projectedBenefit,
      projectedMaturityValue: money((flexible?e.totalPaid:e.totalContribution).plus(projectedBenefit)),
      overdueCount: overdue.length,
      overdueAmount: money(overdue.reduce((s, i) => s.plus(i.amount), ZERO)),
      nextInstallment: next ? this.installmentView(next, e.scheme.gracePeriodDays, today) : null,
      daysToMaturity: Math.ceil((e.maturityDate.getTime() - today.getTime()) / 86_400_000),
    };
  }

  private whereFor(actor: Actor, q?: EnrollmentQueryDto): Prisma.EnrollmentWhereInput {
    const where: Prisma.EnrollmentWhereInput = { ...scopeOf(actor) };
    if (!q) return where;
    if (q.status) where.status = q.status;
    if (q.schemeId) where.schemeId = q.schemeId;
    if (!isCustomer(actor)) {
      if (q.customerId) where.customerId = q.customerId;
      if (q.branchId && !actor.branchId) where.branchId = q.branchId;
    }
    if (q.search) {
      where.OR = [
        { enrollmentNumber: { contains: q.search, mode: 'insensitive' } },
        { customer: { fullName: { contains: q.search, mode: 'insensitive' } } },
        { customer: { mobile: { contains: q.search } } },
      ];
    }
    return where;
  }

  async list(actor: Actor, q: EnrollmentQueryDto) {
    const where = this.whereFor(actor, q);
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.enrollment.findMany({
        where,
        include: {
          scheme: { select: { id: true, name: true, code: true, imageUrl: true, gracePeriodDays: true } },
          customer: { select: { id: true, fullName: true, mobile: true, customerCode: true } },
          branch: { select: { id: true, name: true, code: true } },
          installments: true,
        },
        orderBy: { createdAt: q.order },
        ...skipTake(q),
      }),
      this.prisma.enrollment.count({ where }),
    ]);
    const today = businessToday();
    return paginate(
      rows.map(({ installments, ...e }) => ({ ...e, summary: this.summary({ ...e, installments }, today) })),
      total,
      q,
    );
  }

  async get(actor: Actor, id: string) {
    const e = await this.prisma.enrollment.findFirst({
      where: { id, ...scopeOf(actor) },
      include: {
        scheme: { select: { id: true, name: true, code: true, imageUrl: true, tagline: true, gracePeriodDays: true, allowPrematureRedemption: true, minInstallmentsForPremature: true } },
        customer: { select: { id: true, fullName: true, mobile: true, customerCode: true, email: true } },
        branch: { select: { id: true, name: true, code: true, city: true, phone: true } },
        installments: {
          orderBy: { sequence: 'asc' },
          include: { settledBy: { select: { id: true, receiptNumber: true, method: true, paidAt: true } } },
        },
        redemptionRequests: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
    });
    if (!e) throw AppException.notFound('Enrollment');
    const today = businessToday();
    return {
      ...e,
      installments: e.installments.map((i) => this.installmentView(i, e.scheme.gracePeriodDays, today)),
      summary: this.summary(e, today),
    };
  }

  async create(actor: Actor, dto: CreateEnrollmentDto) {
    const tenantId = actor.tenantId;
    let customerId: string;
    if (isCustomer(actor)) {
      customerId = actor.id;
    } else {
      if (!actor.permissions.includes(PERMISSIONS.ENROLLMENTS_CREATE)) throw AppException.forbidden();
      if (!dto.customerId) throw new AppException('CUSTOMER_REQUIRED', 'Select the customer to enroll');
      customerId = dto.customerId;
    }

    const [customer, scheme] = await Promise.all([
      this.prisma.customer.findFirst({ where: { id: customerId, tenantId, deletedAt: null } }),
      this.prisma.scheme.findFirst({ where: { id: dto.schemeId, tenantId, deletedAt: null }, include: { benefits: { orderBy: { sortOrder: 'asc' } }, terms: { orderBy: { sortOrder: 'asc' } } } }),
    ]);
    if (!customer || (!isCustomer(actor) && actor.branchId && customer.branchId !== actor.branchId)) throw AppException.notFound('Customer');
    if (customer.status !== 'ACTIVE') throw AppException.unprocessable('CUSTOMER_NOT_ACTIVE', 'This customer account is not active');
    if (!scheme) throw AppException.notFound('Scheme');

    // Hidden schemes are counter-only; customers cannot self-enroll in them.
    if (isCustomer(actor) && !scheme.visibleToCustomers) throw AppException.notFound('Scheme');
    const availability = this.schemes.enrollmentAvailability(scheme);
    if (!availability.open) throw AppException.unprocessable('SCHEME_NOT_OPEN', availability.reason!);
    if (dto.termsVersion !== scheme.termsVersion) {
      throw AppException.conflict('TERMS_CHANGED', 'The scheme terms were updated. Please review the latest terms and try again.');
    }
    const amountError = validateInstallmentAmount(scheme, dto.installmentAmount);
    if (amountError) throw new AppException('INVALID_INSTALLMENT_AMOUNT', amountError);

    const amount = money(dto.installmentAmount);
    const branchId = (!isCustomer(actor) && actor.branchId) || dto.branchId || customer.branchId || null;
    if (scheme.branchIds.length && (!branchId || !scheme.branchIds.includes(branchId))) {
      throw AppException.unprocessable('SCHEME_NOT_AT_BRANCH', 'This scheme is not offered at the selected branch');
    }
    if (branchId && branchId !== customer.branchId) {
      const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId, deletedAt: null } });
      if (!branch) throw AppException.notFound('Branch');
    }

    return this.prisma.runInTransaction(async (tx) => {
      // Resuming an abandoned join (same scheme & amount, nothing paid) instead of creating duplicates.
      const abandoned = await tx.enrollment.findFirst({
        where: { tenantId, customerId, schemeId: scheme.id, status: 'PENDING_PAYMENT', installmentAmount: amount, paidInstallments: 0 },
        include: { installments: { orderBy: { sequence: 'asc' }, take: 1 } },
      });
      if (abandoned) return { enrollment: abandoned, firstInstallmentId: abandoned.installments[0].id, resumed: true };

      const start = businessToday();
      const maturity = maturityDate(start, scheme.frequency, scheme.installmentCount, scheme.maturityExtraDays);
      if(scheme.contributionModel==='FAMILY_SHARED')throw new AppException('FAMILY_PLAN_REQUIRED','Start this scheme from Family Gold');
      const count=['ONE_TIME','FLEXIBLE_CONTRIBUTION'].includes(scheme.contributionModel)?1:scheme.installmentCount;
      const schedule = buildSchedule(start, scheme.frequency, count, amount);
      const enrollment = await tx.enrollment.create({
        data: {
          tenantId,
          branchId,
          customerId,
          schemeId: scheme.id,
          enrollmentNumber: await this.sequences.next(tx, tenantId, 'ENROLLMENT'),
          contributionModel:scheme.contributionModel,
          accountingMode: scheme.accountingMode,
          goldPurity: scheme.goldPurity,
          contributionRules:{minInstallmentAmount:scheme.minInstallmentAmount.toString(),maxInstallmentAmount:scheme.maxInstallmentAmount.toString(),amountStep:scheme.amountStep.toString()},
          frequency: scheme.frequency,
          installmentAmount: amount,
          installmentCount: count,
          totalContribution: totalContribution(amount, count),
          startDate: start,
          maturityDate: maturity,
          redeemByDate: addDaysUTC(maturity, scheme.redemptionWindowDays),
          termsVersion: scheme.termsVersion,
          termsSnapshot: scheme.terms.map((t) => ({ content: t.content, isImportant: t.isImportant })),
          benefitsSnapshot: scheme.benefits.map((b) => ({ type: b.type, title: b.title, description: b.description, value: b.value.toString() })),
          termsAcceptedAt: new Date(),
          termsAcceptedIp: RequestContext.get()?.ip,
          installments: { create: schedule.map((r) => ({ tenantId, sequence: r.sequence, amount: r.amount, dueDate: r.dueDate })) },
        },
        include: { installments: { orderBy: { sequence: 'asc' }, take: 1 } },
      });
      await this.audit.record(tx, {
        tenantId, actor, action: 'ENROLLMENT_CREATED', entityType: 'Enrollment', entityId: enrollment.id,
        newValue: { enrollmentNumber: enrollment.enrollmentNumber, schemeId: scheme.id, customerId, installmentAmount: amount, termsVersion: scheme.termsVersion },
      });
      return { enrollment, firstInstallmentId: enrollment.installments[0].id, resumed: false };
    });
  }

  async contribute(actor: Actor,id:string,dto:FlexibleContributionDto){
    if(actor.type!=='customer')throw AppException.forbidden('Customer contribution required');
    return this.prisma.runInTransaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM enrollments WHERE id=${id}::uuid FOR UPDATE`;
      const e=await tx.enrollment.findFirst({where:{id,...scopeOf(actor)}});
      if(!e)throw AppException.notFound('Enrollment');
      if(e.contributionModel!=='FLEXIBLE_CONTRIBUTION')throw AppException.conflict('FIXED_SCHEDULE','This plan uses its configured payment schedule');
      const previous=await tx.installment.findUnique({where:{enrollmentId_contributionKey:{enrollmentId:id,contributionKey:dto.idempotencyKey}}});
      if(previous){if(!previous.amount.eq(dto.amount))throw AppException.conflict('IDEMPOTENCY_CONFLICT','Request already used for a different amount');return {installmentId:previous.id};}
      if(!['ACTIVE','PENDING_PAYMENT'].includes(e.status)||e.maturityDate<=businessToday())throw AppException.conflict('SAVINGS_CLOSED','This plan is no longer accepting contributions');
      if(await tx.redemptionRequest.count({where:{enrollmentId:id,status:{in:['REQUESTED','UNDER_REVIEW','APPROVED']}}}))throw AppException.conflict('REDEMPTION_PENDING','Resolve the open redemption before contributing');
      const rules=e.contributionRules as {minInstallmentAmount:string;maxInstallmentAmount:string;amountStep:string};
      const error=validateInstallmentAmount(rules,dto.amount);if(error)throw new AppException('INVALID_AMOUNT',error);
      const i=await tx.installment.create({data:{tenantId:actor.tenantId,enrollmentId:id,contributionKey:dto.idempotencyKey,sequence:e.installmentCount+1,amount:dto.amount,dueDate:businessToday()}});
      await tx.enrollment.update({where:{id},data:{installmentCount:{increment:1},totalContribution:{increment:dto.amount}}});
      await this.audit.record(tx,{tenantId:actor.tenantId,actor,action:'FLEXIBLE_CONTRIBUTION_STARTED',entityType:'Enrollment',entityId:id,newValue:{installmentId:i.id,amount:dto.amount}});
      return {installmentId:i.id};
    });
  }

  /** Cancels an enrollment on which nothing has been paid (e.g. abandoned join). */
  async cancel(actor: Actor, id: string, reason: string) {
    if (!isCustomer(actor) && !actor.permissions.includes(PERMISSIONS.ENROLLMENTS_CANCEL)) throw AppException.forbidden();
    return this.prisma.runInTransaction(async (tx) => {
      const e = await tx.enrollment.findFirst({ where: { id, ...scopeOf(actor) } });
      if (!e) throw AppException.notFound('Enrollment');
      await tx.$queryRaw`SELECT id FROM enrollments WHERE id = ${id}::uuid FOR UPDATE`;
      const fresh = await tx.enrollment.findUniqueOrThrow({ where: { id } });
      if (fresh.status !== 'PENDING_PAYMENT' || fresh.paidInstallments > 0 || !fresh.ledgerBalance.isZero()) {
        throw AppException.unprocessable('ENROLLMENT_HAS_PAYMENTS', 'Enrollments with payments cannot be cancelled. Please contact the store.');
      }
      const inflight = await tx.payment.count({ where: { enrollmentId: id, status: { in: ['INITIATED', 'PENDING'] } } });
      if (inflight) throw AppException.unprocessable('PAYMENT_IN_PROGRESS', 'A payment is in progress for this enrollment.');
      await tx.installment.updateMany({ where: { enrollmentId: id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
      const updated = await tx.enrollment.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: reason } });
      await this.audit.record(tx, { tenantId: e.tenantId, actor, action: 'ENROLLMENT_CANCELLED', entityType: 'Enrollment', entityId: id, oldValue: { status: e.status }, newValue: { status: 'CANCELLED', reason } });
      return updated;
    });
  }
}
