import { NotificationService } from '../notifications/notification.service';
import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { NotificationType, Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, skipTake } from '../../common/dto/pagination.dto';
import { addDaysUTC, businessToday } from '../../common/utils/dates';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';

export type TargetKind = 'ALL' | 'SELECTED' | 'BRANCH' | 'SCHEME' | 'OVERDUE' | 'UPCOMING';
export interface CampaignTarget {
  kind: TargetKind;
  customerIds?: string[];
  branchId?: string;
  schemeId?: string;
  /** UPCOMING: installments due within this many days */
  days?: number;
}

export interface CampaignInput {
  type: NotificationType;
  title: string;
  body: string;
  imageUrl?: string;
  deepLink?: string;
  target: CampaignTarget;
  scheduledAt?: string;
}

const PREF_FIELD: Partial<Record<NotificationType, 'offers' | 'announcements' | 'schemeUpdates' | 'paymentReminders'>> = {
  OFFER: 'offers',
  ANNOUNCEMENT: 'announcements',
  SCHEME_UPDATE: 'schemeUpdates',
  PAYMENT_REMINDER: 'paymentReminders',
};

/**
 * Admin notification campaigns: compose once, target an audience, send now or at
 * a scheduled time. A worker delivers due campaigns in pages; the per-customer
 * dedupe key makes a retried campaign never notify anyone twice.
 */
@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationService) {}

  private audience(tenantId: string, type: NotificationType, t: CampaignTarget, staffBranch: string | null): Prisma.CustomerWhereInput {
    const today = businessToday();
    const branchId = staffBranch ?? (t.kind === 'BRANCH' ? t.branchId : undefined);
    const pref = PREF_FIELD[type];
    return {
      tenantId,
      status: { in: ['ACTIVE', 'DELETION_REQUESTED'] },
      ...(branchId && { branchId }),
      ...(t.kind === 'SELECTED' && { id: { in: t.customerIds ?? [] } }),
      ...(t.kind === 'SCHEME' && { enrollments: { some: { schemeId: t.schemeId, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } } } }),
      ...(t.kind === 'OVERDUE' && {
        enrollments: { some: { status: { in: ['ACTIVE', 'PENDING_PAYMENT'] }, installments: { some: { status: { in: ['PENDING', 'PROCESSING'] }, dueDate: { lt: today } } } } },
      }),
      ...(t.kind === 'UPCOMING' && {
        enrollments: { some: { status: { in: ['ACTIVE', 'PENDING_PAYMENT'] }, installments: { some: { status: 'PENDING', dueDate: { gte: today, lte: addDaysUTC(today, t.days ?? 3) } } } } },
      }),
      ...(pref && { OR: [{ notificationPreference: null }, { notificationPreference: { [pref]: true } }] }),
    };
  }

  private validate(t: CampaignTarget) {
    if (t.kind === 'SELECTED' && !t.customerIds?.length) throw AppException.unprocessable('NO_RECIPIENTS', 'Choose at least one customer');
    if (t.kind === 'BRANCH' && !t.branchId) throw AppException.unprocessable('BRANCH_REQUIRED', 'Choose a branch');
    if (t.kind === 'SCHEME' && !t.schemeId) throw AppException.unprocessable('SCHEME_REQUIRED', 'Choose a scheme');
  }

  async preview(actor: StaffActor, type: NotificationType, target: CampaignTarget) {
    this.validate(target);
    return { recipients: await this.prisma.customer.count({ where: this.audience(actor.tenantId, type, target, actor.branchId) }) };
  }

  async create(actor: StaffActor, dto: CampaignInput) {
    this.validate(dto.target);
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : new Date();
    if (scheduledAt.getTime() < Date.now() - 60_000) throw AppException.unprocessable('INVALID_SCHEDULE', 'The schedule time is in the past');
    if (scheduledAt.getTime() > Date.now() + 90 * 86_400_000) throw AppException.unprocessable('INVALID_SCHEDULE', 'Campaigns can be scheduled at most 90 days ahead');
    // A branch-level user can only reach their own branch.
    const target: CampaignTarget = actor.branchId ? { ...dto.target, ...(dto.target.kind === 'BRANCH' && { branchId: actor.branchId }), } : dto.target;
    const recipients = await this.prisma.customer.count({ where: this.audience(actor.tenantId, dto.type, target, actor.branchId) });
    if (!recipients) throw AppException.unprocessable('NO_RECIPIENTS', 'No customers match this audience');
    const campaign = await this.prisma.runInTransaction(async (tx) => {
      const c = await tx.notificationCampaign.create({
        data: {
          tenantId: actor.tenantId, type: dto.type, title: dto.title, body: dto.body, imageUrl: dto.imageUrl, deepLink: dto.deepLink,
          target: { ...target, staffBranchId: actor.branchId } as unknown as Prisma.InputJsonValue, scheduledAt, createdById: actor.id, createdByName: actor.name,
        },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'NOTIFICATION_CAMPAIGN_CREATED', entityType: 'NotificationCampaign', entityId: c.id, newValue: { ...dto, estimatedRecipients: recipients } });
      return c;
    });
    if (scheduledAt.getTime() <= Date.now() + 1000) setImmediate(() => void this.tick());
    return { ...campaign, estimatedRecipients: recipients };
  }

  async list(actor: StaffActor, q: { page: number; limit: number }) {
    const where: Prisma.NotificationCampaignWhereInput = { tenantId: actor.tenantId, ...(actor.branchId && { createdById: actor.id }) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notificationCampaign.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.notificationCampaign.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  async cancel(actor: StaffActor, id: string) {
    const r = await this.prisma.notificationCampaign.updateMany({ where: { id, tenantId: actor.tenantId, status: 'SCHEDULED' }, data: { status: 'CANCELLED' } });
    if (!r.count) throw AppException.unprocessable('NOT_CANCELLABLE', 'Only scheduled campaigns can be cancelled');
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'NOTIFICATION_CAMPAIGN_CANCELLED', entityType: 'NotificationCampaign', entityId: id });
    return null;
  }

  @Interval('notification-campaigns', 30_000)
  async tick() {
    if (this.running || process.env.NODE_ENV === 'test') return;
    this.running = true;
    try {
      for (;;) {
        const claimed = await this.prisma.$queryRaw<{ id: string }[]>`
          UPDATE notification_campaigns SET status = 'SENDING', updated_at = now()
           WHERE id = (SELECT id FROM notification_campaigns WHERE status = 'SCHEDULED' AND scheduled_at <= now() ORDER BY scheduled_at LIMIT 1 FOR UPDATE SKIP LOCKED)
          RETURNING id`;
        if (!claimed[0]) break;
        await this.send(claimed[0].id);
      }
    } finally {
      this.running = false;
    }
  }

  /** Delivers one campaign. Public for tests. */
  async send(id: string) {
    const c = await this.prisma.notificationCampaign.findUniqueOrThrow({ where: { id } });
    const target = c.target as unknown as CampaignTarget & { staffBranchId?: string | null };
    const where = this.audience(c.tenantId, c.type, target, target.staffBranchId ?? null);
    const dedupeKey = `campaign:${c.id}`;
    const data = { campaignId: c.id, ...(c.imageUrl && { imageUrl: c.imageUrl }), ...(c.deepLink && { link: c.deepLink }) };
    let cursor: string | undefined;
    let sent = 0;
    try {
      for (;;) {
        const page = await this.prisma.customer.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: 500, ...(cursor && { skip: 1, cursor: { id: cursor } }) });
        if (!page.length) break;
        const r = await this.prisma.$transaction(async tx => {
          const created = await tx.notification.createMany({
          data: page.map((x) => ({ tenantId: c.tenantId, customerId: x.id, type: c.type, title: c.title, body: c.body, data, dedupeKey })),
          skipDuplicates: true,
        });
          await this.notifications.queueBatch(tx, c.tenantId, dedupeKey, page.map(row => row.id));
          return created;
        });
        sent += r.count;
        cursor = page[page.length - 1].id;
      }
      await this.prisma.notificationCampaign.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), recipients: { increment: sent } } });
      await this.audit.record(null, { tenantId: c.tenantId, actor: { type: 'system' }, action: 'NOTIFICATION_CAMPAIGN_SENT', entityType: 'NotificationCampaign', entityId: id, newValue: { recipients: sent } });
    } catch (e) {
      this.logger.error({ msg: 'Campaign failed', id, error: (e as Error).message });
      await this.prisma.notificationCampaign.update({ where: { id }, data: { status: 'FAILED', recipients: { increment: sent }, error: (e as Error).message.slice(0, 500) } });
    }
  }
}
