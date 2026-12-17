import { Injectable } from '@nestjs/common';
import { BannerStatus, Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

export interface BannerInput {
  name?: string;
  title?: string | null;
  subtitle?: string | null;
  imageUrl?: string;
  mobileImageUrl?: string | null;
  desktopImageUrl?: string | null;
  ctaText?: string | null;
  ctaLink?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  status?: BannerStatus;
  priority?: number;
}

const PUBLIC_FIELDS = {
  id: true, name: true, title: true, subtitle: true, imageUrl: true, mobileImageUrl: true, desktopImageUrl: true, ctaText: true, ctaLink: true, priority: true,
} satisfies Prisma.BannerSelect;

@Injectable()
export class BannersService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  /** Banners the customer app should show right now (ACTIVE and inside their schedule), highest priority first. */
  active(tenantId: string) {
    const now = new Date();
    return this.prisma.banner.findMany({
      where: {
        tenantId, deletedAt: null, status: 'ACTIVE',
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
      },
      select: PUBLIC_FIELDS,
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 10,
    });
  }

  async list(tenantId: string, q: { page: number; limit: number; status?: BannerStatus; search?: string }) {
    const where: Prisma.BannerWhereInput = {
      tenantId, deletedAt: null, ...(q.status && { status: q.status }), ...(q.search && { name: { contains: q.search, mode: 'insensitive' } }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.banner.findMany({ where, orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }], ...skipTake(q) }),
      this.prisma.banner.count({ where }),
    ]);
    const now = Date.now();
    return paginate(
      items.map((b) => ({
        ...b,
        // What a customer sees right now, which can differ from the stored status because of the schedule
        live: b.status === 'ACTIVE' && (!b.startsAt || b.startsAt.getTime() <= now) && (!b.endsAt || b.endsAt.getTime() >= now),
      })),
      total,
      q,
    );
  }

  private data(dto: BannerInput) {
    const date = (v: string | null | undefined) => (v === undefined ? undefined : v ? new Date(v) : null);
    return { ...dto, startsAt: date(dto.startsAt), endsAt: date(dto.endsAt) };
  }

  private checkDates(startsAt?: Date | null, endsAt?: Date | null) {
    if (startsAt && endsAt && endsAt < startsAt) throw new AppException('INVALID_DATES', 'End date must be after the start date');
  }

  async create(actor: StaffActor, dto: BannerInput & { name: string; imageUrl: string }) {
    const data = this.data(dto);
    this.checkDates(data.startsAt, data.endsAt);
    return this.prisma.runInTransaction(async (tx) => {
      const banner = await tx.banner.create({ data: { ...data, name: dto.name, imageUrl: dto.imageUrl, tenantId: actor.tenantId } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'BANNER_CREATED', entityType: 'Banner', entityId: banner.id, newValue: banner });
      return banner;
    });
  }

  async update(actor: StaffActor, id: string, dto: BannerInput) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.banner.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Banner');
      const data = this.data(dto);
      this.checkDates(data.startsAt === undefined ? before.startsAt : data.startsAt, data.endsAt === undefined ? before.endsAt : data.endsAt);
      const banner = await tx.banner.update({ where: { id }, data });
      const action = dto.status && dto.status !== before.status ? (dto.status === 'ACTIVE' ? 'BANNER_ACTIVATED' : 'BANNER_DEACTIVATED') : 'BANNER_UPDATED';
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action, entityType: 'Banner', entityId: id, oldValue: before, newValue: banner });
      return banner;
    });
  }

  async remove(actor: StaffActor, id: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.banner.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Banner');
      await tx.banner.update({ where: { id }, data: { deletedAt: new Date(), status: 'INACTIVE' } });
      await tx.offer.updateMany({ where: { bannerId: id }, data: { bannerId: null } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'BANNER_DELETED', entityType: 'Banner', entityId: id, oldValue: before });
      return null;
    });
  }
}
