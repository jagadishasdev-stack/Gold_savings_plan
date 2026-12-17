import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { Actor, isCustomer } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { businessToday } from '../../common/utils/dates';
import { EnrollmentsService } from '../enrollments/enrollments.service';
import { InstallmentQueryDto } from './installment.dto';

@Injectable()
export class InstallmentsService {
  constructor(private readonly prisma: PrismaService, private readonly enrollments: EnrollmentsService) {}

  private scope(actor: Actor): Prisma.InstallmentWhereInput {
    if (isCustomer(actor)) return { tenantId: actor.tenantId, enrollment: { customerId: actor.id } };
    return { tenantId: actor.tenantId, ...(actor.branchId && { enrollment: { branchId: actor.branchId } }) };
  }

  async list(actor: Actor, q: InstallmentQueryDto) {
    const today = businessToday();
    const enrollmentFilter: Prisma.EnrollmentWhereInput = {
      ...(this.scope(actor).enrollment as Prisma.EnrollmentWhereInput),
      ...(q.schemeId && { schemeId: q.schemeId }),
      ...(!isCustomer(actor) && q.customerId && { customerId: q.customerId }),
      ...(!isCustomer(actor) && q.branchId && !actor.branchId && { branchId: q.branchId }),
      ...(q.search && {
        OR: [
          { enrollmentNumber: { contains: q.search, mode: 'insensitive' } },
          { customer: { fullName: { contains: q.search, mode: 'insensitive' } } },
          { customer: { mobile: { contains: q.search } } },
        ],
      }),
    };
    const where: Prisma.InstallmentWhereInput = {
      tenantId: actor.tenantId,
      enrollment: { ...enrollmentFilter, status: { not: 'CANCELLED' } },
      ...(q.enrollmentId && { enrollmentId: q.enrollmentId }),
    };
    switch (q.status) {
      case 'PAID':
        where.status = 'PAID';
        break;
      case 'OVERDUE':
        where.status = { in: ['PENDING', 'PROCESSING'] };
        where.dueDate = { lt: today };
        break;
      case 'UPCOMING':
        where.status = { in: ['PENDING', 'PROCESSING'] };
        where.dueDate = { gte: today };
        break;
      case 'PENDING':
        where.status = { in: ['PENDING', 'PROCESSING'] };
        break;
    }
    if (q.from || q.to) {
      const range = { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) };
      where.AND = [{ dueDate: range }];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.installment.findMany({
        where,
        include: {
          settledBy: { select: { id: true, receiptNumber: true, method: true, paidAt: true } },
          payments: { where: { status: { in: ['FAILED', 'PENDING'] } }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, failureReason: true, createdAt: true } },
          enrollment: {
            select: {
              id: true, enrollmentNumber: true, installmentCount: true,
              scheme: { select: { name: true, gracePeriodDays: true } },
              customer: { select: { id: true, fullName: true, mobile: true, customerCode: true } },
              branch: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ dueDate: q.status === 'PAID' ? 'desc' : 'asc' }, { sequence: 'asc' }],
        ...skipTake(q),
      }),
      this.prisma.installment.count({ where }),
    ]);
    return paginate(
      rows.map((i) => ({
        ...this.enrollments.installmentView(i, i.enrollment.scheme.gracePeriodDays, today),
        lastAttempt: i.payments[0] ?? null,
        enrollment: { id: i.enrollment.id, enrollmentNumber: i.enrollment.enrollmentNumber, installmentCount: i.enrollment.installmentCount, schemeName: i.enrollment.scheme.name },
        customer: i.enrollment.customer,
        branch: i.enrollment.branch,
      })),
      total,
      q,
    );
  }

  async get(actor: Actor, id: string) {
    const i = await this.prisma.installment.findFirst({
      where: { id, ...this.scope(actor) },
      include: {
        settledBy: { select: { id: true, receiptNumber: true, method: true, paidAt: true } },
        payments: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, amount: true, method: true, channel: true, failureReason: true, receiptNumber: true, createdAt: true, paidAt: true } },
        enrollment: { select: { id: true, enrollmentNumber: true, installmentCount: true, scheme: { select: { name: true, gracePeriodDays: true } } } },
      },
    });
    if (!i) throw AppException.notFound('Installment');
    return {
      ...this.enrollments.installmentView(i, i.enrollment.scheme.gracePeriodDays),
      attempts: i.payments,
      enrollment: { id: i.enrollment.id, enrollmentNumber: i.enrollment.enrollmentNumber, installmentCount: i.enrollment.installmentCount, schemeName: i.enrollment.scheme.name },
    };
  }
}
