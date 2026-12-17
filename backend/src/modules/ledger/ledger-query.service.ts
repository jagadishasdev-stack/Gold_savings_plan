import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { lockRow, PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer, scopeOf, StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { toCsv } from '../../common/utils/csv';
import { formatDisplayDate, toDateOnly } from '../../common/utils/dates';
import { money } from '../../common/utils/money';
import { AuditService } from '../audit-logs/audit.service';
import { ReceiptPdfService } from '../payments/receipt-pdf.service';
import { AdjustmentQueryDto, CreateAdjustmentDto, LedgerQueryDto, StatementQueryDto } from './dto/ledger.dto';
import { LedgerService } from './ledger.service';

@Injectable()
export class LedgerQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: LedgerService,
    private readonly audit: AuditService,
    private readonly pdf: ReceiptPdfService,
  ) {}

  private where(actor: Actor, q: Omit<LedgerQueryDto, 'page' | 'limit' | 'order'>): Prisma.LedgerEntryWhereInput {
    return {
      ...scopeOf(actor),
      ...(q.enrollmentId && { enrollmentId: q.enrollmentId }),
      ...(q.schemeId && { enrollment: { schemeId: q.schemeId } }),
      ...(!isCustomer(actor) && q.customerId && { customerId: q.customerId }),
      ...(q.type && { type: q.type }),
      ...(q.direction && { direction: q.direction }),
      ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) }) } }),
      ...(q.search && {
        OR: [
          { entryNumber: { contains: q.search, mode: 'insensitive' } },
          { reference: { contains: q.search, mode: 'insensitive' } },
          { description: { contains: q.search, mode: 'insensitive' } },
        ],
      }),
    };
  }

  async list(actor: Actor, q: LedgerQueryDto) {
    const where = this.where(actor, q);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ledgerEntry.findMany({
        where,
        include: {
          enrollment: { select: { id: true, enrollmentNumber: true, scheme: { select: { name: true } } } },
          payment: { select: { id: true, status: true, method: true, receiptNumber: true } },
          ...(!isCustomer(actor) && { customer: { select: { id: true, fullName: true, customerCode: true } } }),
        },
        orderBy: [{ createdAt: q.order }, { entryNumber: q.order }],
        ...skipTake(q),
      }),
      this.prisma.ledgerEntry.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async statement(actor: Actor, q: StatementQueryDto) {
    const customerId = isCustomer(actor) ? actor.id : q.customerId;
    if (!customerId) throw new AppException('CUSTOMER_REQUIRED', 'Select a customer to generate a statement');
    const customer = await this.prisma.customer.findFirst({ where: { id: customerId, tenantId: actor.tenantId } });
    if (!customer) throw AppException.notFound('Customer');
    const entries = await this.prisma.ledgerEntry.findMany({
      where: this.where(actor, { ...q, customerId }),
      include: { enrollment: { select: { enrollmentNumber: true } } },
      orderBy: [{ createdAt: 'asc' }, { entryNumber: 'asc' }],
      take: 5000,
    });
    const period = `${q.from ? formatDisplayDate(new Date(q.from)) : 'Start'} – ${q.to ? formatDisplayDate(new Date(q.to)) : formatDisplayDate(new Date())}`;
    const stamp = toDateOnly(new Date());
    if (q.format === 'csv') {
      const csv = toCsv(
        ['Date', 'Entry', 'Enrollment', 'Description', 'Debit', 'Credit', 'Balance', 'Reference'],
        entries.map((e) => [
          e.createdAt.toISOString(), e.entryNumber, e.enrollment.enrollmentNumber, e.description,
          e.direction === 'DEBIT' ? e.amount.toFixed(2) : '', e.direction === 'CREDIT' ? e.amount.toFixed(2) : '', e.balanceAfter.toFixed(2), e.reference ?? '',
        ]),
      );
      return { buffer: Buffer.from(csv, 'utf8'), type: 'text/csv; charset=utf-8', filename: `statement-${customer.customerCode}-${stamp}.csv` };
    }
    const tenant = await this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } });
    const buffer = await this.pdf.statement({ store: tenant, customer, period, entries });
    return { buffer, type: 'application/pdf', filename: `statement-${customer.customerCode}-${stamp}.pdf` };
  }

  // ─── Maker-checker adjustments ──────────────────────────────────────────

  async requestAdjustment(actor: StaffActor, dto: CreateAdjustmentDto) {
    const enrollment = await this.prisma.enrollment.findFirst({ where: { id: dto.enrollmentId, ...scopeOf(actor) } });
    if (!enrollment) throw AppException.notFound('Enrollment');
    if (['REDEEMED', 'CANCELLED'].includes(enrollment.status)) throw AppException.unprocessable('ENROLLMENT_CLOSED', 'Closed enrollments cannot be adjusted');
    const amount = money(dto.amount);
    if (amount.lte(0)) throw new AppException('INVALID_AMOUNT', 'Amount must be greater than zero');
    return this.prisma.runInTransaction(async (tx) => {
      const adj = await tx.ledgerAdjustment.create({
        data: { tenantId: actor.tenantId, enrollmentId: enrollment.id, direction: dto.direction, amount, reason: dto.reason, requestedById: actor.id },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'ADJUSTMENT_REQUESTED', entityType: 'LedgerAdjustment', entityId: adj.id, newValue: adj });
      return adj;
    });
  }

  async listAdjustments(actor: StaffActor, q: AdjustmentQueryDto) {
    const where: Prisma.LedgerAdjustmentWhereInput = {
      tenantId: actor.tenantId,
      ...(actor.branchId && { enrollment: { branchId: actor.branchId } }),
      ...(q.status && { status: q.status }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.ledgerAdjustment.findMany({
        where,
        include: {
          enrollment: { select: { id: true, enrollmentNumber: true, customer: { select: { fullName: true, customerCode: true } } } },
          requestedBy: { select: { id: true, name: true } },
          reviewedBy: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: q.order },
        ...skipTake(q),
      }),
      this.prisma.ledgerAdjustment.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  /** A different user must approve; approval posts an immutable ADJUSTMENT ledger entry. */
  async reviewAdjustment(actor: StaffActor, id: string, action: 'APPROVE' | 'REJECT', notes?: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const found = await tx.ledgerAdjustment.findFirst({ where: { id, tenantId: actor.tenantId, ...(actor.branchId && { enrollment: { branchId: actor.branchId } }) } });
      if (!found) throw AppException.notFound('Adjustment');
      await lockRow(tx, 'ledger_adjustments', id);
      const adj = await tx.ledgerAdjustment.findUniqueOrThrow({ where: { id } });
      if (adj.status !== 'PENDING') throw AppException.unprocessable('ADJUSTMENT_ALREADY_REVIEWED', 'This adjustment has already been reviewed');
      if (adj.requestedById === actor.id) throw AppException.forbidden('Adjustments must be approved by a different user');

      let ledgerEntryId: string | null = null;
      if (action === 'APPROVE') {
        const entry = await this.ledger.post(tx, {
          enrollmentId: adj.enrollmentId,
          type: 'ADJUSTMENT',
          direction: adj.direction,
          amount: adj.amount,
          description: `Adjustment · ${adj.reason}`.slice(0, 300),
          reference: `ADJ-${adj.id.slice(0, 8).toUpperCase()}`,
          createdById: actor.id,
        });
        ledgerEntryId = entry.id;
      }
      const updated = await tx.ledgerAdjustment.update({
        where: { id },
        data: { status: action === 'APPROVE' ? 'APPROVED' : 'REJECTED', reviewedById: actor.id, reviewedAt: new Date(), reviewNotes: notes, ledgerEntryId },
      });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: action === 'APPROVE' ? 'ADJUSTMENT_APPROVED' : 'ADJUSTMENT_REJECTED',
        entityType: 'LedgerAdjustment', entityId: id, oldValue: { status: 'PENDING' }, newValue: { status: updated.status, ledgerEntryId, notes },
      });
      return updated;
    });
  }
}
