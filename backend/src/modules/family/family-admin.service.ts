import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { FamilyService } from './family.service';
import { FamilyAdminListQuery } from './family.dto';

/** Cross-family listings for the admin console: rewards, redemptions, contributions and per-group trails. */
@Injectable()
export class FamilyAdminService {
  constructor(private readonly families: FamilyService) {}

  /** Group scope (tenant, branch, plan, type, search) without the group-creation date filter. */
  private groups(actor: StaffActor, q: FamilyAdminListQuery) {
    return this.families.scope(actor, { ...q, from: undefined, to: undefined });
  }

  private within(q: FamilyAdminListQuery) {
    return q.from || q.to ? { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) } : undefined;
  }

  async rewards(actor: StaffActor, q: FamilyAdminListQuery) {
    const where: Prisma.FamilyRewardWhereInput = { group: this.groups(actor, q), ...(q.status && { status: q.status }), earnedAt: this.within(q) };
    const [items, total] = await this.families.prisma.$transaction([
      this.families.prisma.familyReward.findMany({
        where,
        include: {
          group: { select: { id: true, name: true, code: true, branch: { select: { name: true } } } },
          member: { select: { customer: { select: { fullName: true } } } },
          rule: { select: { name: true, trigger: true } },
        },
        orderBy: [{ earnedAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.families.prisma.familyReward.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async redemptions(actor: StaffActor, q: FamilyAdminListQuery) {
    const where: Prisma.FamilyRedemptionWhereInput = { group: this.groups(actor, q), ...(q.status && { status: q.status }), createdAt: this.within(q) };
    const [items, total] = await this.families.prisma.$transaction([
      this.families.prisma.familyRedemption.findMany({
        where,
        include: { group: { select: { id: true, name: true, code: true, rulesSnapshot: true, branch: { select: { name: true } } } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.families.prisma.familyRedemption.count({ where }),
    ]);
    return paginate(
      items.map(({ group: { rulesSnapshot, ...group }, ...r }) => ({ ...r, group: { ...group, redemptionMode: (rulesSnapshot as { redemptionMode?: string }).redemptionMode } })),
      total, q,
    );
  }

  async contributions(actor: StaffActor, q: FamilyAdminListQuery) {
    const where: Prisma.FamilyContributionWhereInput = { group: this.groups(actor, q), createdAt: this.within(q) };
    const [items, total, sum] = await this.families.prisma.$transaction([
      this.families.prisma.familyContribution.findMany({
        where,
        include: {
          group: { select: { id: true, name: true, code: true } },
          member: { select: { role: true, customer: { select: { fullName: true, mobile: true, customerCode: true } } } },
          payment: { select: { status: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...skipTake(q),
      }),
      this.families.prisma.familyContribution.count({ where }),
      this.families.prisma.familyContribution.aggregate({ where, _sum: { amount: true, goldWeight: true } }),
    ]);
    return { ...paginate(items, total, q), totals: { amount: sum._sum.amount ?? new Prisma.Decimal(0), goldWeight: sum._sum.goldWeight ?? new Prisma.Decimal(0) } };
  }

  async audit(actor: StaffActor, id: string) {
    await this.families.access(this.families.prisma, actor, id);
    return this.families.prisma.auditLog.findMany({
      where: { tenantId: actor.tenantId, entityType: 'FamilyGroup', entityId: id },
      select: { id: true, action: true, actorType: true, actorName: true, newValue: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Notifications fan out one per member; staff see each delivery with its recipient. */
  async notifications(actor: StaffActor, id: string) {
    await this.families.access(this.families.prisma, actor, id);
    return this.families.prisma.notification.findMany({
      where: { tenantId: actor.tenantId, data: { path: ['groupId'], equals: id } },
      select: { id: true, title: true, body: true, readAt: true, createdAt: true, customer: { select: { fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }
}
