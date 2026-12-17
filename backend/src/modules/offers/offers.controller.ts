import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsDecimal, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min, MinLength } from 'class-validator';
import { DiscountType, OfferStatus, Prisma } from '@prisma/client';
import type { Request } from 'express';
import { CurrentActor, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { RequireFeature } from '../app-config/feature.decorator';

class OfferDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(5000) description: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) ctaLabel?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) ctaUrl?: string;
  @ApiProperty() @IsDateString() validFrom: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() validTo?: string;
  @ApiPropertyOptional({ enum: OfferStatus }) @IsOptional() @IsEnum(OfferStatus) status?: OfferStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ example: 'FESTIVE', description: 'Admin-defined offer type' }) @IsOptional() @Matches(/^[A-Z][A-Z0-9_]{1,39}$/) offerType?: string;
  @ApiPropertyOptional({ enum: DiscountType }) @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType;
  @ApiPropertyOptional({ example: '10', description: 'Percent (PERCENT) or rupees per item (FLAT)' }) @IsOptional() @Transform(({ value }) => (typeof value === 'number' ? String(value) : value)) @IsDecimal({ decimal_digits: '0,2' }) discountValue?: string;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) applicableCategoryIds?: string[];
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) applicableProductIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10_000) terms?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID() bannerId?: string | null;
}

class UpdateOfferDto implements Partial<OfferDto> {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(3) @MaxLength(160) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) subtitle?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(10) @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) ctaLabel?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) ctaUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() validFrom?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() validTo?: string;
  @ApiPropertyOptional({ enum: OfferStatus }) @IsOptional() @IsEnum(OfferStatus) status?: OfferStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ example: 'FESTIVE', description: 'Admin-defined offer type' }) @IsOptional() @Matches(/^[A-Z][A-Z0-9_]{1,39}$/) offerType?: string;
  @ApiPropertyOptional({ enum: DiscountType }) @IsOptional() @IsEnum(DiscountType) discountType?: DiscountType;
  @ApiPropertyOptional({ example: '10', description: 'Percent (PERCENT) or rupees per item (FLAT)' }) @IsOptional() @Transform(({ value }) => (typeof value === 'number' ? String(value) : value)) @IsDecimal({ decimal_digits: '0,2' }) discountValue?: string;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('4', { each: true }) applicableCategoryIds?: string[];
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) applicableProductIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10_000) terms?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsUUID() bannerId?: string | null;
}

class OfferQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OfferStatus }) @IsOptional() @IsEnum(OfferStatus) status?: OfferStatus;
}

@ApiTags('Offers')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@RequireFeature('OFFERS')
@Controller('offers')
export class OffersController {
  constructor(private readonly prisma: PrismaService, private readonly tenants: TenantResolver, private readonly audit: AuditService) {}

  private liveWhere(tenantId: string): Prisma.OfferWhereInput {
    const now = new Date();
    return { tenantId, deletedAt: null, status: 'ACTIVE', validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gte: now } }] };
  }

  @Get()
  @Public()
  async list(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Query() q: OfferQueryDto) {
    const tenant = await this.tenants.fromRequest(req);
    const staff = actor && isStaff(actor) && actor.permissions.includes(PERMISSIONS.OFFERS_READ);
    const where: Prisma.OfferWhereInput = staff
      ? { tenantId: tenant.id, deletedAt: null, ...(q.status && { status: q.status }), ...(q.search && { title: { contains: q.search, mode: 'insensitive' } }) }
      : this.liveWhere(tenant.id);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.offer.findMany({ where, orderBy: [{ sortOrder: 'asc' }, { validFrom: 'desc' }], ...skipTake(q) }),
      this.prisma.offer.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Get(':id')
  @Public()
  async get(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Param('id', ParseUUIDPipe) id: string) {
    const tenant = await this.tenants.fromRequest(req);
    const staff = actor && isStaff(actor);
    const offer = await this.prisma.offer.findFirst({ where: staff ? { id, tenantId: tenant.id, deletedAt: null } : { id, ...this.liveWhere(tenant.id) } });
    if (!offer) throw AppException.notFound('Offer');
    return offer;
  }

  /** Discount sanity and that linked banner / categories / products belong to this tenant. */
  private async checkTargets(tenantId: string, dto: Partial<OfferDto>, current?: { discountType: DiscountType; discountValue: Prisma.Decimal }) {
    const type = dto.discountType ?? current?.discountType ?? 'NONE';
    const value = new Prisma.Decimal(dto.discountValue ?? current?.discountValue ?? 0);
    if (type === 'PERCENT' && (value.lte(0) || value.gt(100))) throw AppException.unprocessable('INVALID_DISCOUNT', 'A percentage discount must be between 0 and 100');
    if (type === 'FLAT' && value.lte(0)) throw AppException.unprocessable('INVALID_DISCOUNT', 'Enter the discount amount');
    if (dto.bannerId && !(await this.prisma.banner.count({ where: { id: dto.bannerId, tenantId, deletedAt: null } }))) throw AppException.notFound('Banner');
    if (dto.applicableCategoryIds?.length) {
      const n = await this.prisma.productCategory.count({ where: { tenantId, id: { in: dto.applicableCategoryIds } } });
      if (n !== new Set(dto.applicableCategoryIds).size) throw AppException.notFound('Category');
    }
    if (dto.applicableProductIds?.length) {
      const n = await this.prisma.product.count({ where: { tenantId, id: { in: dto.applicableProductIds } } });
      if (n !== new Set(dto.applicableProductIds).size) throw AppException.notFound('Product');
    }
  }

  @Post()
  @RequirePermissions(PERMISSIONS.OFFERS_MANAGE)
  @ResponseMessage('Offer created')
  async create(@CurrentActor() actor: StaffActor, @Body() dto: OfferDto) {
    if (dto.validTo && dto.validTo < dto.validFrom) throw new AppException('INVALID_DATES', 'End date must be after the start date');
    await this.checkTargets(actor.tenantId, dto);
    return this.prisma.runInTransaction(async (tx) => {
      const offer = await tx.offer.create({ data: { ...dto, tenantId: actor.tenantId, validFrom: new Date(dto.validFrom), validTo: dto.validTo ? new Date(dto.validTo) : null } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'OFFER_CREATED', entityType: 'Offer', entityId: offer.id, newValue: offer });
      return offer;
    });
  }

  @Patch(':id')
  @RequirePermissions(PERMISSIONS.OFFERS_MANAGE)
  @ResponseMessage('Offer updated')
  async update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOfferDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.offer.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Offer');
      await this.checkTargets(actor.tenantId, dto, before);
      const offer = await tx.offer.update({
        where: { id },
        data: { ...dto, ...(dto.validFrom && { validFrom: new Date(dto.validFrom) }), ...(dto.validTo !== undefined && { validTo: dto.validTo ? new Date(dto.validTo) : null }) },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'OFFER_UPDATED', entityType: 'Offer', entityId: id, oldValue: before, newValue: offer });
      return offer;
    });
  }

  @Delete(':id')
  @RequirePermissions(PERMISSIONS.OFFERS_MANAGE)
  @ResponseMessage('Offer archived')
  async remove(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.offer.findFirst({ where: { id, tenantId: actor.tenantId, deletedAt: null } });
      if (!before) throw AppException.notFound('Offer');
      await tx.offer.update({ where: { id }, data: { deletedAt: new Date(), status: 'ARCHIVED' } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'OFFER_ARCHIVED', entityType: 'Offer', entityId: id });
      return null;
    });
  }
}
