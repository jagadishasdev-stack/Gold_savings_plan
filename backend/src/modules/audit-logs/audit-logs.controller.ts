import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ActorType, Prisma } from '@prisma/client';
import { CurrentActor, RequirePermissions } from '../../common/decorators/auth.decorators';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class AuditQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() entryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) action?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) entityType?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) entityId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() actorId?: string;
  @ApiPropertyOptional({ enum: ActorType }) @IsOptional() @IsEnum(ActorType) actorType?: ActorType;
  @ApiPropertyOptional({ description: 'Everything done by or to this customer / user / record' }) @IsOptional() @IsString() @MaxLength(64) subjectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

@ApiTags('Audit logs')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditLogsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('actors')
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  async actors(@CurrentActor() actor: StaffActor) {
    // Historical identities remain searchable after an account is renamed or removed.
    return this.prisma.auditLog.findMany({
      where: { tenantId: actor.tenantId, actorType: 'USER', actorId: { not: null } },
      distinct: ['actorId'], orderBy: { createdAt: 'desc' },
      select: { actorId: true, actorName: true },
    });
  }

  @Get()
  @RequirePermissions(PERMISSIONS.AUDIT_LOGS_READ)
  async list(@CurrentActor() actor: StaffActor, @Query() q: AuditQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      tenantId: actor.tenantId,
      ...(q.entryId && { id: q.entryId }),
      ...(q.action && { action: q.action }),
      ...(q.entityType && { entityType: q.entityType }),
      ...(q.entityId && { entityId: q.entityId }),
      ...(q.actorId && { actorId: q.actorId }),
      ...(q.actorType && { actorType: q.actorType }),
      // actor_id is a UUID column, so only compare it when the value is one
      ...(q.subjectId && { AND: [{ OR: [...(UUID_RE.test(q.subjectId) ? [{ actorId: q.subjectId }] : []), { entityId: q.subjectId }] }] }),
      ...((q.from || q.to) && { createdAt: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lte: new Date(q.to) }) } }),
      ...(q.search && {
        OR: [
          { action: { contains: q.search, mode: 'insensitive' } },
          { actorName: { contains: q.search, mode: 'insensitive' } },
          { entityType: { contains: q.search, mode: 'insensitive' } },
          { entityId: { contains: q.search } },
        ],
      }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: q.order }, ...skipTake(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(items, total, q);
  }
}
