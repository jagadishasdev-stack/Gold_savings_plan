import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength } from 'class-validator';
import { Prisma, RecordStatus } from '@prisma/client';
import type { Request } from 'express';
import { CurrentActor, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { TenantResolver } from '../tenants/tenant-resolver.service';

class BranchDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(160) name: string;
  @ApiProperty() @Matches(/^[A-Z0-9-]{2,32}$/, { message: 'Code must be 2-32 uppercase letters, digits or -' }) code: string;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) address: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) city: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) state: string;
  @ApiProperty() @Matches(/^[1-9]\d{5}$/) pincode: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[+\d][\d\s-]{6,19}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() mapUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) openingHours?: string;
}

class UpdateBranchDto implements Partial<BranchDto> {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(5) @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(100) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(100) state?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[1-9]\d{5}$/) pincode?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[+\d][\d\s-]{6,19}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() mapUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) openingHours?: string;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

@ApiTags('Branches')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@Controller('branches')
export class BranchesController {
  constructor(private readonly prisma: PrismaService, private readonly tenants: TenantResolver, private readonly audit: AuditService) {}

  @Get()
  @Public()
  async list(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Query() q: PaginationQueryDto) {
    const tenant = await this.tenants.fromRequest(req);
    const staff = actor && isStaff(actor);
    const where: Prisma.BranchWhereInput = {
      tenantId: tenant.id,
      deletedAt: null,
      ...(!staff && { status: 'ACTIVE' }),
      ...(q.search && { OR: [{ name: { contains: q.search, mode: 'insensitive' } }, { city: { contains: q.search, mode: 'insensitive' } }, { code: { contains: q.search, mode: 'insensitive' } }] }),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.branch.findMany({
        where,
        orderBy: { name: 'asc' },
        ...(staff && { include: { _count: { select: { customers: true, enrollments: true, users: true } } } }),
        ...skipTake(q),
      }),
      this.prisma.branch.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Get(':id')
  @Public()
  async get(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenants.fromRequest(req);
    const b = await this.prisma.branch.findFirst({ where: { id, tenantId: tenant.id, deletedAt: null } });
    if (!b) throw AppException.notFound('Branch');
    return b;
  }

  @Post()
  @RequirePermissions(PERMISSIONS.BRANCHES_MANAGE)
  @ResponseMessage('Branch created')
  async create(@CurrentActor() actor: StaffActor, @Body() dto: BranchDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const b = await tx.branch.create({ data: { ...dto, tenantId: actor.tenantId } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'BRANCH_CREATED', entityType: 'Branch', entityId: b.id, newValue: b });
      return b;
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.BRANCHES_MANAGE)
  @ResponseMessage('Branch updated')
  async update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBranchDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.branch.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Branch');
      const b = await tx.branch.update({ where: { id }, data: dto });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'BRANCH_UPDATED', entityType: 'Branch', entityId: id, oldValue: before, newValue: b });
      return b;
    });
  }
}
