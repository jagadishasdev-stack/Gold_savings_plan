import { Injectable } from '@nestjs/common';
import { GoldPurity, Prisma, Scheme, SchemeBenefit, SchemeStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer, isStaff, StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { businessToday, parseDateOnly, toDateOnly } from '../../common/utils/dates';
import { money } from '../../common/utils/money';
import { AuditService } from '../audit-logs/audit.service';
import { CreateSchemeDto, SchemeQueryDto, UpdateSchemeDto } from './dto/scheme.dto';
import { buildSchedule, maturityDate, monetaryBenefit, totalContribution, validateInstallmentAmount } from './scheme-math';

const STATUS_TRANSITIONS: Record<SchemeStatus, SchemeStatus[]> = {
  DRAFT: ['ACTIVE', 'ARCHIVED'],
  ACTIVE: ['PAUSED', 'CLOSED'],
  PAUSED: ['ACTIVE', 'CLOSED'],
  CLOSED: ['ARCHIVED'],
  ARCHIVED: [],
};

const DETAIL_INCLUDE = {
  benefits: { orderBy: { sortOrder: 'asc' } },
  terms: { orderBy: { sortOrder: 'asc' } },
  faqs: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.SchemeInclude;

type SchemeWithBenefits = Scheme & { benefits: SchemeBenefit[] };

@Injectable()
export class SchemesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Whether customers can currently join this scheme, and why not. */
  enrollmentAvailability(s: Scheme, today = businessToday()): { open: boolean; reason?: string } {
    if (s.status !== 'ACTIVE' || s.deletedAt) return { open: false, reason: 'This scheme is not open for enrollment' };
    if (s.enrollmentStartDate && today < s.enrollmentStartDate) return { open: false, reason: `Enrollment opens on ${toDateOnly(s.enrollmentStartDate)}` };
    if (s.enrollmentEndDate && today > s.enrollmentEndDate) return { open: false, reason: 'Enrollment for this scheme has closed' };
    return { open: true };
  }

  /** Server-computed figures so clients never do financial arithmetic. */
  summarise(s: SchemeWithBenefits, amount: Prisma.Decimal.Value = s.installmentAmount) {
    const count=['ONE_TIME','FLEXIBLE_CONTRIBUTION'].includes(s.contributionModel)?1:s.installmentCount;
    const total = totalContribution(amount, count);
    const benefit = monetaryBenefit(s.benefits, amount, count);
    return {
      installmentAmount: money(amount),
      totalContribution: total,
      projectedBenefit: benefit,
      projectedMaturityValue: money(total.plus(benefit)),
    };
  }

  /** What customers (and anonymous visitors) may see: active, visible, open for enrollment and offered at the customer's branch. */
  private publicWhere(tenantId: string, actor?: Actor): Prisma.SchemeWhereInput {
    const today = businessToday();
    const branchId = actor && isCustomer(actor) ? actor.branchId : undefined;
    return {
      tenantId,
      status: 'ACTIVE',
      deletedAt: null,
      visibleToCustomers: true,
      AND: [
        { OR: [{ enrollmentStartDate: null }, { enrollmentStartDate: { lte: today } }] },
        { OR: [{ enrollmentEndDate: null }, { enrollmentEndDate: { gte: today } }] },
        ...(actor && isCustomer(actor) ? [{ OR: [{ branchIds: { isEmpty: true } }, ...(branchId ? [{ branchIds: { has: branchId } }] : [])] }] : []),
      ],
    };
  }

  /** Every listed branch must belong to this store. */
  private async assertBranches(tx: Prisma.TransactionClient, tenantId: string, branchIds?: string[]) {
    if (!branchIds?.length) return;
    const unique = [...new Set(branchIds)];
    if ((await tx.branch.count({ where: { id: { in: unique }, tenantId, deletedAt: null } })) !== unique.length) throw AppException.notFound('Branch');
  }

  async list(tenantId: string, actor: Actor | undefined, q: SchemeQueryDto) {
    const staff = actor && isStaff(actor);
    const where: Prisma.SchemeWhereInput = staff
      ? { tenantId, deletedAt: null, ...(q.status && { status: q.status }) }
      : this.publicWhere(tenantId, actor);
    if (q.search) where.OR = [{ name: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }];

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.scheme.findMany({
        where,
        include: { benefits: { orderBy: { sortOrder: 'asc' } }, ...(staff && { _count: { select: { enrollments: true } } }) },
        orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }, { createdAt: q.order }],
        ...skipTake(q),
      }),
      this.prisma.scheme.count({ where }),
    ]);
    return paginate(
      rows.map((s) => ({ ...s, ...this.summarise(s), availability: this.enrollmentAvailability(s) })),
      total,
      q,
    );
  }

  async get(tenantId: string, actor: Actor | undefined, id: string) {
    const staff = actor && isStaff(actor);
    const scheme = await this.prisma.scheme.findFirst({
      where: staff ? { id, tenantId, deletedAt: null } : { id, ...this.publicWhere(tenantId, actor) },
      include: DETAIL_INCLUDE,
    });
    if (!scheme) throw AppException.notFound('Scheme');
    return { ...scheme, ...this.summarise(scheme), availability: this.enrollmentAvailability(scheme), ...this.quoteFor(scheme) };
  }

  /** Payment schedule preview for a chosen installment amount starting today. */
  quoteFor(scheme: SchemeWithBenefits, amount: Prisma.Decimal.Value = scheme.installmentAmount) {
    const start = businessToday();
    const maturity = maturityDate(start, scheme.frequency, scheme.installmentCount, scheme.maturityExtraDays);
    return {
      startDate: toDateOnly(start),
      maturityDate: toDateOnly(maturity),
      schedule: buildSchedule(start, scheme.frequency, ['ONE_TIME','FLEXIBLE_CONTRIBUTION'].includes(scheme.contributionModel)?1:scheme.installmentCount, amount).map((r) => ({
        sequence: r.sequence,
        dueDate: toDateOnly(r.dueDate),
        amount: r.amount,
      })),
    };
  }

  async quote(tenantId: string, actor: Actor | undefined, id: string, amount?: string) {
    const scheme = await this.prisma.scheme.findFirst({ where: { id, tenantId, deletedAt: null }, include: { benefits: true } });
    if (!scheme) throw AppException.notFound('Scheme');
    const chosen = amount ?? scheme.installmentAmount.toString();
    const error = validateInstallmentAmount(scheme, chosen);
    if (error) throw new AppException('INVALID_INSTALLMENT_AMOUNT', error);
    return { ...this.summarise(scheme, chosen), ...this.quoteFor(scheme, chosen), installmentCount: scheme.installmentCount, frequency: scheme.frequency };
  }

  private validateRules(d: { installmentAmount: string; minInstallmentAmount: string; maxInstallmentAmount: string; amountStep: string; enrollmentStartDate?: string | null; enrollmentEndDate?: string | null; minInstallmentsForPremature?: number; installmentCount: number }) {
    const min = new Prisma.Decimal(d.minInstallmentAmount);
    const max = new Prisma.Decimal(d.maxInstallmentAmount);
    if (min.gt(max)) throw new AppException('INVALID_SCHEME', 'Minimum installment cannot exceed maximum installment');
    const err = validateInstallmentAmount(d, d.installmentAmount);
    if (err) throw new AppException('INVALID_SCHEME', `Default installment: ${err}`);
    if (d.enrollmentStartDate && d.enrollmentEndDate && d.enrollmentStartDate > d.enrollmentEndDate) {
      throw new AppException('INVALID_SCHEME', 'Enrollment end date must be after the start date');
    }
    if ((d.minInstallmentsForPremature ?? 0) > d.installmentCount) {
      throw new AppException('INVALID_SCHEME', 'Premature redemption threshold cannot exceed the number of installments');
    }
  }

  private children(dto: Pick<CreateSchemeDto, 'benefits' | 'terms' | 'faqs'>) {
    return {
      benefits: dto.benefits?.map((b, i) => ({ type: b.type, title: b.title, description: b.description, value: new Prisma.Decimal(b.value), sortOrder: i })),
      terms: dto.terms?.map((t, i) => ({ content: t.content, isImportant: !!t.isImportant, sortOrder: i })),
      faqs: dto.faqs?.map((f, i) => ({ question: f.question, answer: f.answer, sortOrder: i })),
    };
  }

  /** Gold accumulation needs a purity; money savings never carries one. */
  private accounting(mode: string | undefined, purity: string | null | undefined) {
    const accountingMode = mode ?? 'MONEY_SAVINGS';
    if (accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && !purity) throw new AppException('PURITY_REQUIRED', 'Choose the gold purity for a gold-accumulation scheme');
    return { accountingMode, goldPurity: accountingMode === 'GOLD_WEIGHT_ACCUMULATION' ? (purity as GoldPurity) : null };
  }

  async create(actor: StaffActor, dto: CreateSchemeDto) {
    this.validateRules(dto);
    const accounting = this.accounting(dto.accountingMode, dto.goldPurity);
    if(dto.contributionModel==='FLEXIBLE_CONTRIBUTION'&&dto.benefits.some(b=>b.type==='BONUS_INSTALLMENT'))throw new AppException('INVALID_BENEFIT','Flexible plans use percentage, fixed or non-monetary benefits, not bonus installments');
    const { benefits, terms, faqs } = this.children(dto);
    return this.prisma.runInTransaction(async (tx) => {
      await this.assertBranches(tx, actor.tenantId, dto.branchIds);
      const scheme = await tx.scheme.create({
        data: {
          tenantId: actor.tenantId,
          code: dto.code,
          contributionModel: dto.contributionModel,
          branchIds: [...new Set(dto.branchIds ?? [])],
          visibleToCustomers: dto.visibleToCustomers ?? true,
          ...accounting,
          name: dto.name,
          tagline: dto.tagline,
          description: dto.description,
          imageUrl: dto.imageUrl,
          frequency: dto.frequency,
          installmentCount: dto.installmentCount,
          installmentAmount: dto.installmentAmount,
          minInstallmentAmount: dto.minInstallmentAmount,
          maxInstallmentAmount: dto.maxInstallmentAmount,
          amountStep: dto.amountStep,
          gracePeriodDays: dto.gracePeriodDays,
          maturityExtraDays: dto.maturityExtraDays,
          redemptionWindowDays: dto.redemptionWindowDays,
          allowPrematureRedemption: dto.allowPrematureRedemption,
          minInstallmentsForPremature: dto.minInstallmentsForPremature,
          eligibility: dto.eligibility,
          enrollmentStartDate: dto.enrollmentStartDate ? parseDateOnly(dto.enrollmentStartDate.slice(0, 10)) : null,
          enrollmentEndDate: dto.enrollmentEndDate ? parseDateOnly(dto.enrollmentEndDate.slice(0, 10)) : null,
          isFeatured: dto.isFeatured,
          sortOrder: dto.sortOrder,
          status: 'DRAFT',
          benefits: { create: benefits },
          terms: { create: terms },
          faqs: { create: faqs ?? [] },
        },
        include: DETAIL_INCLUDE,
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'SCHEME_CREATED', entityType: 'Scheme', entityId: scheme.id, newValue: scheme });
      return scheme;
    });
  }

  async update(actor: StaffActor, id: string, dto: UpdateSchemeDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.scheme.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null }, include: DETAIL_INCLUDE });
      if (!before) throw AppException.notFound('Scheme');
      if (before.status === 'ARCHIVED') throw AppException.unprocessable('SCHEME_ARCHIVED', 'Archived schemes cannot be edited');

      if((dto.contributionModel??before.contributionModel)==='FLEXIBLE_CONTRIBUTION'&&(dto.benefits??before.benefits).some(b=>b.type==='BONUS_INSTALLMENT'))throw new AppException('INVALID_BENEFIT','Flexible plans cannot promise bonus installments');
      const merged = {
        installmentAmount: dto.installmentAmount ?? before.installmentAmount.toString(),
        minInstallmentAmount: dto.minInstallmentAmount ?? before.minInstallmentAmount.toString(),
        maxInstallmentAmount: dto.maxInstallmentAmount ?? before.maxInstallmentAmount.toString(),
        amountStep: dto.amountStep ?? before.amountStep.toString(),
        installmentCount: dto.installmentCount ?? before.installmentCount,
        minInstallmentsForPremature: dto.minInstallmentsForPremature ?? before.minInstallmentsForPremature,
        enrollmentStartDate: dto.enrollmentStartDate ?? (before.enrollmentStartDate ? toDateOnly(before.enrollmentStartDate) : null),
        enrollmentEndDate: dto.enrollmentEndDate ?? (before.enrollmentEndDate ? toDateOnly(before.enrollmentEndDate) : null),
      };
      this.validateRules(merged);
      await this.assertBranches(tx, actor.tenantId, dto.branchIds);

      const { benefits, terms, faqs } = this.children(dto as CreateSchemeDto);
      // Existing enrollments keep the snapshot they agreed to; changed terms bump the version for new joiners.
      const termsChanged = !!(dto.terms || dto.benefits);
      const { benefits: _b, terms: _t, faqs: _f, enrollmentStartDate, enrollmentEndDate, branchIds, accountingMode, goldPurity, ...scalar } = dto;
      // Existing enrollments keep the accounting they joined with (snapshotted on the enrollment).
      const accounting = accountingMode !== undefined || goldPurity !== undefined ? this.accounting(accountingMode ?? before.accountingMode, goldPurity !== undefined ? goldPurity : before.goldPurity) : null;
      const scheme = await tx.scheme.update({
        where: { id },
        data: {
          ...scalar,
          ...(branchIds && { branchIds: [...new Set(branchIds)] }),
          ...(accounting ?? {}),
          ...(enrollmentStartDate !== undefined && { enrollmentStartDate: enrollmentStartDate ? parseDateOnly(enrollmentStartDate.slice(0, 10)) : null }),
          ...(enrollmentEndDate !== undefined && { enrollmentEndDate: enrollmentEndDate ? parseDateOnly(enrollmentEndDate.slice(0, 10)) : null }),
          ...(termsChanged && { termsVersion: { increment: 1 } }),
          ...(benefits && { benefits: { deleteMany: {}, create: benefits } }),
          ...(terms && { terms: { deleteMany: {}, create: terms } }),
          ...(faqs && { faqs: { deleteMany: {}, create: faqs } }),
        },
        include: DETAIL_INCLUDE,
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'SCHEME_UPDATED', entityType: 'Scheme', entityId: id, oldValue: before, newValue: scheme });
      return scheme;
    });
  }

  async changeStatus(actor: StaffActor, id: string, status: SchemeStatus) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.scheme.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null }, include: { benefits: true, terms: true } });
      if (!before) throw AppException.notFound('Scheme');
      if (before.status === status) return before;
      if (!STATUS_TRANSITIONS[before.status].includes(status)) {
        throw AppException.unprocessable('INVALID_STATUS_TRANSITION', `A ${before.status.toLowerCase()} scheme cannot be moved to ${status.toLowerCase()}`);
      }
      if (status === 'ACTIVE' && (before.benefits.length === 0 || before.terms.length === 0)) {
        throw AppException.unprocessable('SCHEME_INCOMPLETE', 'Add at least one benefit and one term before activating');
      }
      const scheme = await tx.scheme.update({ where: { id }, data: { status } });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: `SCHEME_${status}`, entityType: 'Scheme', entityId: id,
        oldValue: { status: before.status }, newValue: { status },
      });
      return scheme;
    });
  }
}
