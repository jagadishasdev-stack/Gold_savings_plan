import { Injectable } from '@nestjs/common';
import { Enrollment, Prisma, RedemptionStatus, Scheme } from '@prisma/client';
import { lockRow, PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer, isStaff, scopeOf } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { businessToday, formatDisplayDate, parseDateOnly, toDateOnly } from '../../common/utils/dates';
import { formatINR, money, ZERO } from '../../common/utils/money';
import { PERMISSIONS } from '../../common/rbac';
import { AuditService } from '../audit-logs/audit.service';
import { LedgerService } from '../ledger/ledger.service';
import { NotificationService } from '../notifications/notification.service';
import { monetaryBenefit } from '../schemes/scheme-math';
import { MaturityService } from './maturity.service';
import { ErpBridgeService } from '../../common/integrations/erp-bridge.service';
import { CreateErpSaleDto, CreateRedemptionDto, RedemptionAction, RedemptionQueryDto } from './redemption.dto';

const OPEN: RedemptionStatus[] = ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'];

const TRANSITIONS: Record<RedemptionAction, { from: RedemptionStatus[]; to: RedemptionStatus; permission?: string }> = {
  REVIEW: { from: ['REQUESTED'], to: 'UNDER_REVIEW', permission: PERMISSIONS.REDEMPTIONS_REVIEW },
  APPROVE: { from: ['REQUESTED', 'UNDER_REVIEW'], to: 'APPROVED', permission: PERMISSIONS.REDEMPTIONS_APPROVE },
  REJECT: { from: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'], to: 'REJECTED', permission: PERMISSIONS.REDEMPTIONS_APPROVE },
  COMPLETE: { from: ['APPROVED'], to: 'COMPLETED', permission: PERMISSIONS.REDEMPTIONS_APPROVE },
  CANCEL: { from: ['REQUESTED', 'UNDER_REVIEW'], to: 'CANCELLED', permission: PERMISSIONS.REDEMPTIONS_APPROVE },
};

type EnrollmentWithScheme = Enrollment & { scheme: Pick<Scheme, 'name' | 'allowPrematureRedemption' | 'minInstallmentsForPremature'> };

@Injectable()
export class RedemptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly ledger: LedgerService,
    private readonly maturity: MaturityService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationService,
    private readonly erpBridge: ErpBridgeService,
  ) {}

  /** What the customer can redeem today, computed entirely on the server. */
  computeQuote(e: EnrollmentWithScheme, hasOpenRequest: boolean, today = businessToday()) {
    const flexible=e.contributionModel==='FLEXIBLE_CONTRIBUTION';
    const allPaid = flexible?e.totalPaid.gt(0):e.paidInstallments >= e.installmentCount;
    const matured = e.status === 'MATURED' || (allPaid && e.maturityDate <= today);
    const projectedBenefit = monetaryBenefit((e.benefitsSnapshot as any[]) ?? [], flexible?e.totalPaid:e.installmentAmount, flexible?1:e.installmentCount);
    const pendingBenefit = matured && e.benefitCredited.isZero() ? projectedBenefit : ZERO;
    const benefitAmount = matured ? money(e.benefitCredited.plus(pendingBenefit)) : ZERO;
    const eligibleAmount = money(e.ledgerBalance.plus(pendingBenefit));

    const reasons: string[] = [];
    if (e.status === 'REDEEMED') reasons.push('This savings plan has already been redeemed.');
    else if (e.status === 'CANCELLED') reasons.push('This enrollment was cancelled.');
    if (hasOpenRequest) reasons.push('A redemption request is already in progress.');
    if (e.ledgerBalance.lte(0)) reasons.push('There is no balance to redeem yet.');
    if (!matured && e.status !== 'REDEEMED' && e.status !== 'CANCELLED') {
      if (!e.scheme.allowPrematureRedemption) reasons.push(`Redemption opens on maturity (${formatDisplayDate(e.maturityDate)}) after all installments are paid.`);
      else if (e.paidInstallments < e.scheme.minInstallmentsForPremature) {
        reasons.push(`Early redemption needs at least ${e.scheme.minInstallmentsForPremature} paid installments.`);
      }
    }

    const conditions = [
      ...(((e.termsSnapshot as any[]) ?? []).filter((t) => t.isImportant).map((t) => String(t.content))),
      projectedBenefit.gt(0)
        ? `The scheme benefit of ${formatINR(projectedBenefit)} applies only when all ${e.installmentCount} installments are paid and the plan matures on ${formatDisplayDate(e.maturityDate)}.`
        : null,
      !matured && e.scheme.allowPrematureRedemption ? 'Redeeming before maturity forfeits the scheme benefit.' : null,
      `Savings should be redeemed by ${formatDisplayDate(e.redeemByDate)}.`,
    ].filter(Boolean) as string[];

    return {
      enrollmentId: e.id,
      enrollmentNumber: e.enrollmentNumber,
      schemeName: e.scheme.name,
      status: e.status,
      totalContribution: e.totalPaid,
      ledgerBalance: e.ledgerBalance,
      benefitAmount,
      projectedBenefit,
      eligibleAmount,
      isPremature: !matured,
      isMatured: matured,
      maturityDate: toDateOnly(e.maturityDate),
      redeemByDate: toDateOnly(e.redeemByDate),
      paidInstallments: e.paidInstallments,
      installmentCount: e.installmentCount,
      canRedeem: reasons.length === 0,
      reasons,
      conditions,
    };
  }

  async quote(actor: Actor, enrollmentId: string) {
    const e = await this.prisma.enrollment.findFirst({
      where: { id: enrollmentId, ...scopeOf(actor) },
      include: { scheme: { select: { name: true, allowPrematureRedemption: true, minInstallmentsForPremature: true } } },
    });
    if (!e) throw AppException.notFound('Enrollment');
    const open = await this.prisma.redemptionRequest.count({ where: { enrollmentId, status: { in: OPEN } } });
    return this.computeQuote(e, open > 0);
  }

  async create(actor: Actor, dto: CreateRedemptionDto) {
    if (!isCustomer(actor) && !actor.permissions.includes(PERMISSIONS.REDEMPTIONS_REVIEW)) throw AppException.forbidden();
    if (dto.preferredBranchId) {
      const b = await this.prisma.branch.findFirst({ where: { id: dto.preferredBranchId, tenantId: actor.tenantId, status: 'ACTIVE', deletedAt: null } });
      if (!b) throw AppException.notFound('Branch');
    }
    if (dto.preferredDate && dto.preferredDate.slice(0, 10) < toDateOnly(businessToday())) {
      throw new AppException('INVALID_DATE', 'Preferred date cannot be in the past');
    }
    return this.prisma.runInTransaction(async (tx) => {
      const found = await tx.enrollment.findFirst({ where: { id: dto.enrollmentId, ...scopeOf(actor) } });
      if (!found) throw AppException.notFound('Enrollment');
      await lockRow(tx, 'enrollments', found.id);
      const e = await tx.enrollment.findUniqueOrThrow({
        where: { id: found.id },
        include: { scheme: { select: { name: true, allowPrematureRedemption: true, minInstallmentsForPremature: true } } },
      });
      const open = await tx.redemptionRequest.count({ where: { enrollmentId: e.id, status: { in: OPEN } } });
      const q = this.computeQuote(e, open > 0);
      if (!q.canRedeem) throw AppException.unprocessable('REDEMPTION_NOT_ALLOWED', q.reasons[0]);
      const inflight = await tx.payment.count({ where: { enrollmentId: e.id, status: { in: ['INITIATED', 'PENDING'] } } });
      if (inflight) throw AppException.unprocessable('PAYMENT_IN_PROGRESS', 'Please wait for your pending payment to complete.');

      const request = await tx.redemptionRequest.create({
        data: {
          tenantId: e.tenantId,
          branchId: e.branchId,
          preferredBranchId: dto.preferredBranchId ?? e.branchId,
          customerId: e.customerId,
          enrollmentId: e.id,
          requestNumber: await this.sequences.next(tx, e.tenantId, 'REDEMPTION'),
          isPremature: q.isPremature,
          totalContribution: q.totalContribution,
          benefitAmount: q.benefitAmount,
          eligibleAmount: q.eligibleAmount,
          preferredDate: dto.preferredDate ? parseDateOnly(dto.preferredDate.slice(0, 10)) : null,
          customerNotes: dto.notes,
        },
      });
      await this.audit.record(tx, { tenantId: e.tenantId, actor, action: 'REDEMPTION_REQUESTED', entityType: 'RedemptionRequest', entityId: request.id, newValue: request });
      await this.notifications.notify(tx, {
        tenantId: e.tenantId, customerId: e.customerId, type: 'SCHEME_UPDATE', title: 'Redemption request received',
        body: `We have received your request ${request.requestNumber} to redeem ${formatINR(q.eligibleAmount)}. Our team will contact you shortly.`,
        data: { redemptionId: request.id }, dedupeKey: `redemption-requested:${request.id}`,
      });
      return request;
    });
  }

  async list(actor: Actor, q: RedemptionQueryDto) {
    const where: Prisma.RedemptionRequestWhereInput = {
      ...scopeOf(actor),
      ...(q.status && { status: q.status }),
      ...(!isCustomer(actor) && q.customerId && { customerId: q.customerId }),
      ...(!isCustomer(actor) && q.branchId && !actor.branchId && { branchId: q.branchId }),
      ...(q.search && {
        OR: [
          { requestNumber: { contains: q.search, mode: 'insensitive' } },
          { enrollment: { enrollmentNumber: { contains: q.search, mode: 'insensitive' } } },
          ...(!isCustomer(actor) ? [{ customer: { fullName: { contains: q.search, mode: 'insensitive' as const } } }] : []),
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.redemptionRequest.findMany({
        where,
        include: {
          enrollment: { select: { id: true, enrollmentNumber: true, scheme: { select: { name: true } } } },
          customer: { select: { id: true, fullName: true, customerCode: true, mobile: true } },
          preferredBranch: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: q.order },
        ...skipTake(q),
      }),
      this.prisma.redemptionRequest.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async get(actor: Actor, id: string) {
    const r = await this.prisma.redemptionRequest.findFirst({
      where: { id, ...scopeOf(actor) },
      include: {
        enrollment: { include: { scheme: { select: { name: true, allowPrematureRedemption: true, minInstallmentsForPremature: true } } } },
        customer: { select: { id: true, fullName: true, customerCode: true, mobile: true } },
        preferredBranch: true,
        reviewedBy: { select: { id: true, name: true } },
        ledgerEntry: true,
      },
    });
    if (!r) throw AppException.notFound('Redemption request');
    return r;
  }

  /**
   * Phase 2 of the ERP integration: creates a real sale in the Jewellery
   * ERP for the items the customer is taking, with the redemption's
   * eligibleAmount applied as a payment line, then hands back the ERP's
   * invoice number — ready to paste into the existing COMPLETE action's
   * invoiceReference. Does not itself change the redemption's status;
   * staff still review and hit COMPLETE as before (see redemptions.controller.ts).
   */
  async createErpSale(actor: Actor, id: string, dto: CreateErpSaleDto) {
    if (!isStaff(actor) || !actor.permissions.includes(PERMISSIONS.REDEMPTIONS_APPROVE)) throw AppException.forbidden();
    const r = await this.prisma.redemptionRequest.findFirst({
      where: { id, ...scopeOf(actor) },
      include: { customer: { select: { fullName: true, mobile: true } } },
    });
    if (!r) throw AppException.notFound('Redemption request');
    if (r.status !== 'APPROVED') throw AppException.unprocessable('INVALID_STATUS', 'The redemption must be APPROVED before creating the matching ERP sale.');

    const result = await this.erpBridge.createRedemptionSale({
      articleNumbers: dto.articleNumbers,
      redemptionAmount: Number(r.eligibleAmount),
      additionalCashPaid: dto.additionalCashPaid,
      customerName: r.customer.fullName,
      customerMobile: r.customer.mobile,
      redemptionReference: r.requestNumber,
    });
    return { invoiceNumber: result.invoiceNumber, saleId: result.saleId, netPayable: result.netPayable };
  }

  async update(actor: Actor, id: string, action: RedemptionAction, notes?: string, invoiceReference?: string) {
    const rule = TRANSITIONS[action];
    if (isCustomer(actor)) {
      if (action !== 'CANCEL') throw AppException.forbidden();
    } else if (rule.permission && !actor.permissions.includes(rule.permission)) {
      throw AppException.forbidden();
    }
    if (action === 'REJECT' && !notes) throw new AppException('NOTES_REQUIRED', 'Please add a reason for rejecting this request');
    if (action === 'COMPLETE' && !invoiceReference) throw new AppException('INVOICE_REQUIRED', 'Enter the jewellery invoice number to complete the redemption');

    return this.prisma.runInTransaction(async (tx) => {
      const found = await tx.redemptionRequest.findFirst({ where: { id, ...scopeOf(actor) } });
      if (!found) throw AppException.notFound('Redemption request');
      await lockRow(tx, 'redemption_requests', id);
      const r = await tx.redemptionRequest.findUniqueOrThrow({ where: { id } });
      if (!rule.from.includes(r.status)) {
        throw AppException.unprocessable('INVALID_STATUS_TRANSITION', `A ${r.status.toLowerCase().replace('_', ' ')} request cannot be ${action.toLowerCase()}d`);
      }

      const data: Prisma.RedemptionRequestUpdateInput = { status: rule.to };
      if (!isCustomer(actor)) Object.assign(data, { reviewedBy: { connect: { id: actor.id } }, reviewedAt: new Date(), ...(notes && { reviewNotes: notes }) });

      if (action === 'APPROVE' || action === 'COMPLETE') {
        // Settle maturity (credits benefit) first so the amounts reflect the ledger.
        await this.maturity.matureIfDue(tx, r.enrollmentId);
        const e = await tx.enrollment.findUniqueOrThrow({
          where: { id: r.enrollmentId },
          include: { scheme: { select: { name: true, allowPrematureRedemption: true, minInstallmentsForPremature: true } } },
        });
        const q = this.computeQuote(e, false);
        if (!q.canRedeem) throw AppException.unprocessable('REDEMPTION_NOT_ALLOWED', q.reasons[0]);
        Object.assign(data, { totalContribution: q.totalContribution, benefitAmount: q.benefitAmount, eligibleAmount: q.eligibleAmount, isPremature: q.isPremature });

        if (action === 'COMPLETE') {
          const entry = await this.ledger.post(tx, {
            enrollmentId: e.id,
            type: 'REDEMPTION',
            direction: 'DEBIT',
            amount: e.ledgerBalance,
            goldWeight: e.goldBalance,
            description: `Redeemed against jewellery purchase · Invoice ${invoiceReference}`.slice(0, 300),
            reference: r.requestNumber,
            createdById: actor.id,
          });
          await tx.installment.updateMany({ where: { enrollmentId: e.id, status: 'PENDING' }, data: { status: 'CANCELLED' } });
          await tx.enrollment.update({ where: { id: e.id }, data: { status: 'REDEEMED', redeemedAt: new Date() } });
          Object.assign(data, { completedAt: new Date(), invoiceReference, ledgerEntry: { connect: { id: entry.id } }, eligibleAmount: e.ledgerBalance });
        }
      }

      const updated = await tx.redemptionRequest.update({ where: { id }, data });
      await this.audit.record(tx, {
        tenantId: r.tenantId, actor, action: `REDEMPTION_${rule.to}`, entityType: 'RedemptionRequest', entityId: id,
        oldValue: { status: r.status }, newValue: { status: rule.to, notes, invoiceReference, eligibleAmount: updated.eligibleAmount },
      });
      const messages: Partial<Record<RedemptionStatus, string>> = {
        UNDER_REVIEW: `Your redemption request ${r.requestNumber} is being reviewed.`,
        APPROVED: `Your redemption request ${r.requestNumber} for ${formatINR(updated.eligibleAmount)} is approved. Visit the showroom to choose your jewellery.`,
        REJECTED: `Your redemption request ${r.requestNumber} could not be approved${notes ? `: ${notes}` : ''}.`,
        COMPLETED: `Your savings of ${formatINR(updated.eligibleAmount)} were redeemed against invoice ${invoiceReference}. Thank you!`,
        CANCELLED: `Your redemption request ${r.requestNumber} was cancelled.`,
      };
      await this.notifications.notify(tx, {
        tenantId: r.tenantId, customerId: r.customerId, type: 'SCHEME_UPDATE', title: 'Redemption update',
        body: messages[rule.to]!, data: { redemptionId: id, status: rule.to }, dedupeKey: `redemption:${id}:${rule.to}`,
      });
      return updated;
    });
  }
}
