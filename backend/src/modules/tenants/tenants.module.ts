import { Body, Controller, Get, Global, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { CurrentActor, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { TenantResolver } from './tenant-resolver.service';

class CreateTenantDto {
  @ApiProperty({ example: 'premium-jewellers' }) @Matches(/^[a-z0-9][a-z0-9-]{1,63}$/) slug: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(160) name: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^#[0-9a-fA-F]{6}$/) primaryColor?: string;
}

@ApiTags('Tenants (platform)')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.TENANTS_MANAGE)
  async list(@Query() q: PaginationQueryDto) {
    const where = { deletedAt: null, ...(q.search && { name: { contains: q.search, mode: 'insensitive' as const } }) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.tenant.findMany({ where, orderBy: { name: 'asc' }, ...skipTake(q), include: { _count: { select: { branches: true, customers: true } } } }),
      this.prisma.tenant.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.TENANTS_MANAGE)
  @ResponseMessage('Tenant created')
  async create(@CurrentActor() actor: StaffActor, @Body() dto: CreateTenantDto) {
    const tenant = await this.prisma.tenant.create({ data: dto });
    await this.audit.record(null, { tenantId: tenant.id, actor, action: 'TENANT_CREATED', entityType: 'Tenant', entityId: tenant.id, newValue: tenant });
    return tenant;
  }
}

@Global()
@Module({ controllers: [TenantsController], providers: [TenantResolver], exports: [TenantResolver] })
export class TenantsModule {}
