import { Injectable } from '@nestjs/common';
import { CustomerStatus, Prisma } from '@prisma/client';
import { ErpBridgeService } from '../../common/integrations/erp-bridge.service';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../prisma/sequence.service';
import { AppException } from '../../common/errors/app.exception';
import { StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { normaliseMobile } from '../../common/utils/mask';
import { parseDateOnly } from '../../common/utils/dates';
import { AuditService } from '../audit-logs/audit.service';
import { TokenService } from '../auth/token.service';
import { CreateCustomerDto, CustomerQueryDto, UpdateCustomerDto } from './customer.dto';

@Injectable()
export class CustomersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequences: SequenceService,
    private readonly audit: AuditService,
    private readonly tokens: TokenService,
    private readonly erpBridge: ErpBridgeService,
  ) {}

  private scope(actor: StaffActor): Prisma.CustomerWhereInput {
    return { tenantId: actor.tenantId, ...(actor.branchId && { branchId: actor.branchId }) };
  }

  private async assertBranch(actor: StaffActor, branchId?: string) {
    if (!branchId) return;
    if (actor.branchId && branchId !== actor.branchId) throw AppException.forbidden('You can only assign customers to your branch');
    const b = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId: actor.tenantId, deletedAt: null } });
    if (!b) throw AppException.notFound('Branch');
  }

  async list(actor: StaffActor, q: CustomerQueryDto) {
    const where: Prisma.CustomerWhereInput = {
      ...this.scope(actor),
      ...(q.status ? { status: q.status } : { status: { not: 'DELETED' } }),
      ...(q.branchId && !actor.branchId && { branchId: q.branchId }),
      ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) }) } }),
      ...(q.search && {
        OR: [
          { fullName: { contains: q.search, mode: 'insensitive' } },
          { mobile: { contains: q.search.replace(/\D/g, '') || q.search } },
          { customerCode: { contains: q.search, mode: 'insensitive' } },
          { email: { contains: q.search, mode: 'insensitive' } },
        ],
      }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({
        where,
        include: { branch: { select: { id: true, name: true, code: true } } },
        orderBy: { createdAt: q.order },
        ...skipTake(q),
      }),
      this.prisma.customer.count({ where }),
    ]);
    const ids = rows.map((r) => r.id);
    const totals = ids.length
      ? await this.prisma.enrollment.groupBy({
          by: ['customerId'],
          where: { customerId: { in: ids }, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED', 'PENDING_PAYMENT'] } },
          _sum: { ledgerBalance: true },
          _count: { _all: true },
        })
      : [];
    const byId = new Map(totals.map((t) => [t.customerId, t]));
    return paginate(
      rows.map((c) => ({ ...c, activeEnrollments: byId.get(c.id)?._count._all ?? 0, totalSaved: byId.get(c.id)?._sum.ledgerBalance ?? new Prisma.Decimal(0) })),
      total,
      q,
    );
  }

  async get(actor: StaffActor, id: string) {
    const c = await this.prisma.customer.findFirst({
      where: { id, ...this.scope(actor) },
      include: { branch: true, addresses: true, notificationPreference: true },
    });
    if (!c) throw AppException.notFound('Customer');
    const [agg, enrollments, openRedemptions, lastPayment] = await Promise.all([
      this.prisma.enrollment.aggregate({ where: { customerId: id, status: { not: 'CANCELLED' } }, _sum: { totalPaid: true, ledgerBalance: true } }),
      this.prisma.enrollment.groupBy({ by: ['status'], where: { customerId: id }, _count: { _all: true } }),
      this.prisma.redemptionRequest.count({ where: { customerId: id, status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } } }),
      this.prisma.payment.findFirst({ where: { customerId: id, status: 'SUCCESS' }, orderBy: { paidAt: 'desc' }, select: { paidAt: true, amount: true } }),
    ]);
    return {
      ...c,
      stats: {
        totalPaid: agg._sum.totalPaid ?? new Prisma.Decimal(0),
        currentBalance: agg._sum.ledgerBalance ?? new Prisma.Decimal(0),
        enrollmentsByStatus: Object.fromEntries(enrollments.map((e) => [e.status, e._count._all])),
        openRedemptions,
        lastPayment,
      },
    };
  }

  /**
   * Jewellery ERP integration (Phase 4 of
   * /Users/a1989/.claude/plans/velvet-painting-kernighan.md): the ERP's
   * customer page looks this up by mobile — the shared identity key
   * between the two systems — to show a customer's savings balance
   * without needing their internal GSA customer id.
   */
  async summaryByMobile(actor: StaffActor, mobile: string) {
    const normalised = normaliseMobile(mobile);
    if (!normalised) return { found: false as const };
    const c = await this.prisma.customer.findFirst({ where: { mobile: normalised, ...this.scope(actor) }, select: { id: true, fullName: true, customerCode: true } });
    if (!c) return { found: false as const };
    const [agg, openRedemptions] = await Promise.all([
      this.prisma.enrollment.aggregate({ where: { customerId: c.id, status: { not: 'CANCELLED' } }, _sum: { totalPaid: true, ledgerBalance: true }, _count: { _all: true } }),
      this.prisma.redemptionRequest.count({ where: { customerId: c.id, status: { in: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'] } } }),
    ]);
    return {
      found: true as const,
      customerId: c.id,
      fullName: c.fullName,
      customerCode: c.customerCode,
      currentBalance: agg._sum.ledgerBalance ?? new Prisma.Decimal(0),
      totalPaid: agg._sum.totalPaid ?? new Prisma.Decimal(0),
      activeEnrollments: agg._count._all,
      openRedemptions,
    };
  }

  /** Phase 4, other direction: this customer's Jewellery ERP purchase history, for GSA's own customer page. */
  async erpSummary(actor: StaffActor, id: string) {
    const c = await this.prisma.customer.findFirst({ where: { id, ...this.scope(actor) }, select: { mobile: true } });
    if (!c) throw AppException.notFound('Customer');
    return this.erpBridge.getCustomerPurchaseSummary(c.mobile);
  }

  async create(actor: StaffActor, dto: CreateCustomerDto) {
    const mobile = normaliseMobile(dto.mobile);
    if (!mobile) throw new AppException('INVALID_MOBILE', 'Enter a valid 10-digit mobile number');
    const branchId = actor.branchId ?? dto.branchId;
    await this.assertBranch(actor, branchId);
    return this.prisma.runInTransaction(async (tx) => {
      const exists = await tx.customer.findUnique({ where: { tenantId_mobile: { tenantId: actor.tenantId, mobile } } });
      if (exists) throw AppException.conflict('CUSTOMER_EXISTS', 'A customer with this mobile number already exists');
      const customer = await tx.customer.create({
        data: {
          tenantId: actor.tenantId,
          branchId,
          customerCode: await this.sequences.next(tx, actor.tenantId, 'CUSTOMER'),
          fullName: dto.fullName,
          mobile,
          email: dto.email?.toLowerCase(),
          pincode: dto.pincode,
          dateOfBirth: dto.dateOfBirth ? parseDateOnly(dto.dateOfBirth.slice(0, 10)) : null,
          notificationPreference: { create: {} },
          ...(dto.address && { addresses: { create: { ...dto.address, isPrimary: true } } }),
        },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CUSTOMER_CREATED', entityType: 'Customer', entityId: customer.id, newValue: customer });
      return customer;
    });
  }

  async update(actor: StaffActor, id: string, dto: UpdateCustomerDto) {
    await this.assertBranch(actor, dto.branchId);
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.customer.findFirst({ where: { id, ...this.scope(actor) }, include: { addresses: true } });
      if (!before) throw AppException.notFound('Customer');
      if (before.status === 'DELETED') throw AppException.unprocessable('CUSTOMER_DELETED', 'Deleted customers cannot be edited');
      const { address, dateOfBirth, ...rest } = dto;
      const customer = await tx.customer.update({
        where: { id },
        data: {
          ...rest,
          ...(rest.email && { email: rest.email.toLowerCase() }),
          ...(dateOfBirth && { dateOfBirth: parseDateOnly(dateOfBirth.slice(0, 10)) }),
        },
      });
      if (address) {
        const primary = before.addresses.find((a) => a.isPrimary);
        if (primary) await tx.customerAddress.update({ where: { id: primary.id }, data: address });
        else await tx.customerAddress.create({ data: { ...address, customerId: id, isPrimary: true } });
      }
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CUSTOMER_UPDATED', entityType: 'Customer', entityId: id, oldValue: before, newValue: { ...customer, address } });
      return customer;
    });
  }

  async changeStatus(actor: StaffActor, id: string, status: CustomerStatus, reason: string) {
    const result = await this.prisma.runInTransaction(async (tx) => {
      const before = await tx.customer.findFirst({ where: { id, ...this.scope(actor) } });
      if (!before) throw AppException.notFound('Customer');
      if (before.status === 'DELETED') throw AppException.unprocessable('CUSTOMER_DELETED', 'This customer has been deleted');
      if (status === 'DELETED') {
        const open = await tx.enrollment.count({ where: { customerId: id, OR: [{ status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } }, { ledgerBalance: { gt: 0 } }] } });
        if (open) throw AppException.unprocessable('CUSTOMER_HAS_SAVINGS', 'Close or redeem all savings before deleting this customer');
        await tx.enrollment.updateMany({ where: { customerId: id, status: 'PENDING_PAYMENT' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancellationReason: 'Account deleted' } });
        const updated = await tx.customer.update({ where: { id }, data: anonymise(id) });
        await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'CUSTOMER_DELETED', entityType: 'Customer', entityId: id, oldValue: { status: before.status }, newValue: { status: 'DELETED', reason } });
        return updated;
      }
      const updated = await tx.customer.update({ where: { id }, data: { status } });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: status === 'ACTIVE' ? 'CUSTOMER_ACTIVATED' : status === 'BLOCKED' ? 'CUSTOMER_BLOCKED' : 'CUSTOMER_DEACTIVATED',
        entityType: 'Customer', entityId: id, oldValue: { status: before.status }, newValue: { status, reason },
      });
      return updated;
    });
    if (status !== 'ACTIVE') await this.tokens.revokeAllFor({ customerId: id });
    return result;
  }
}

/** Removes personal data while keeping financial records linked for statutory retention. */
export function anonymise(id: string): Prisma.CustomerUpdateInput {
  return {
    status: 'DELETED',
    deletedAt: new Date(),
    fullName: 'Deleted customer',
    mobile: `X${id.replace(/-/g, '').slice(0, 14)}`,
    email: null,
    pincode: null,
    dateOfBirth: null,
    photoUrl: null,
    addresses: { deleteMany: {} },
  };
}
