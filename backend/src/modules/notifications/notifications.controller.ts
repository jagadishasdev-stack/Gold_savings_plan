import { NotificationService } from './notification.service';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsBooleanString, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { NotificationType, Prisma } from '@prisma/client';
import { CurrentActor, CustomerOnly, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { RequireFeature } from '../app-config/feature.decorator';

class NotificationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsBooleanString() unread?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(Object.values(NotificationType)) type?: NotificationType;
}

class AdminNotificationQueryDto extends NotificationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
}

class BroadcastDto {
  @ApiProperty({ enum: ['ANNOUNCEMENT', 'OFFER', 'SCHEME_UPDATE'] }) @IsIn(['ANNOUNCEMENT', 'OFFER', 'SCHEME_UPDATE']) type: NotificationType;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(160) title: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(1000) body: string;
  @ApiPropertyOptional({ description: 'Only customers of this branch' }) @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ description: 'Only customers enrolled in this scheme' }) @IsOptional() @IsUUID() schemeId?: string;
}

const PREF_FIELD: Partial<Record<NotificationType, 'offers' | 'announcements' | 'schemeUpdates'>> = {
  OFFER: 'offers',
  ANNOUNCEMENT: 'announcements',
  SCHEME_UPDATE: 'schemeUpdates',
};

@ApiTags('Notifications')
@ApiBearerAuth()
@RequireFeature('NOTIFICATIONS')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationService) {}

  @Get()
  @CustomerOnly()
  async list(@CurrentActor() actor: CustomerActor, @Query() q: NotificationQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      tenantId: actor.tenantId,
      customerId: actor.id,
      ...(q.unread === 'true' && { readAt: null }),
      ...(q.type && { type: q.type }),
    };
    const [items, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { customerId: actor.id, readAt: null } }),
    ]);
    return { ...paginate(items, total, q), unreadCount: unread };
  }

  @Get('unread-count')
  @CustomerOnly()
  async unreadCount(@CurrentActor() actor: CustomerActor) {
    return { unreadCount: await this.prisma.notification.count({ where: { customerId: actor.id, readAt: null } }) };
  }

  @Patch('read-all')
  @CustomerOnly()
  async readAll(@CurrentActor() actor: CustomerActor) {
    const r = await this.prisma.notification.updateMany({ where: { customerId: actor.id, readAt: null }, data: { readAt: new Date() } });
    return { updated: r.count };
  }

  @Patch(':id/read')
  @CustomerOnly()
  async read(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, customerId: actor.id, readAt: null }, data: { readAt: new Date() } });
    if (!r.count) {
      const exists = await this.prisma.notification.count({ where: { id, customerId: actor.id } });
      if (!exists) throw AppException.notFound('Notification');
    }
    return this.prisma.notification.findUniqueOrThrow({ where: { id } });
  }

  // ─── Staff ────────────────────────────────────────────────────────────

  @Get('admin')
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_READ)
  async adminList(@CurrentActor() actor: StaffActor, @Query() q: AdminNotificationQueryDto) {
    const where: Prisma.NotificationWhereInput = {
      tenantId: actor.tenantId,
      ...(actor.branchId && { customer: { branchId: actor.branchId } }),
      ...(q.customerId && { customerId: q.customerId }),
      ...(q.type && { type: q.type }),
      ...(q.search && { title: { contains: q.search, mode: 'insensitive' } }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, include: { customer: { select: { id: true, fullName: true, customerCode: true } } }, orderBy: { createdAt: 'desc' }, ...skipTake(q) }),
      this.prisma.notification.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Post('broadcast')
  @HttpCode(201)
  @RequirePermissions(PERMISSIONS.NOTIFICATIONS_SEND)
  @ResponseMessage('Notification sent')
  async broadcast(@CurrentActor() actor: StaffActor, @Body() dto: BroadcastDto) {
    const branchId = actor.branchId ?? dto.branchId;
    const pref = PREF_FIELD[dto.type];
    const where: Prisma.CustomerWhereInput = {
      tenantId: actor.tenantId,
      status: { in: ['ACTIVE', 'DELETION_REQUESTED'] },
      ...(branchId && { branchId }),
      ...(dto.schemeId && { enrollments: { some: { schemeId: dto.schemeId, status: { in: ['ACTIVE', 'COMPLETED', 'MATURED'] } } } }),
      ...(pref && { OR: [{ notificationPreference: null }, { notificationPreference: { [pref]: true } }] }),
    };
    const batchId = `broadcast:${Date.now()}`;
    let cursor: string | undefined;
    let sent = 0;
    // Fan out in pages so large tenants never load every customer at once.
    for (;;) {
      const page = await this.prisma.customer.findMany({ where, select: { id: true }, orderBy: { id: 'asc' }, take: 500, ...(cursor && { skip: 1, cursor: { id: cursor } }) });
      if (!page.length) break;
      const r = await this.prisma.$transaction(async tx => {
        const created = await tx.notification.createMany({
        data: page.map((c) => ({ tenantId: actor.tenantId, customerId: c.id, type: dto.type, title: dto.title, body: dto.body, data: { batchId }, dedupeKey: batchId })),
        skipDuplicates: true,
      });
        await this.notifications.queueBatch(tx, actor.tenantId, batchId, page.map(row => row.id));
        return created;
      });
      sent += r.count;
      cursor = page[page.length - 1].id;
    }
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'NOTIFICATION_BROADCAST', entityType: 'Notification', entityId: batchId, newValue: { ...dto, recipients: sent } });
    return { recipients: sent, batchId };
  }
}
