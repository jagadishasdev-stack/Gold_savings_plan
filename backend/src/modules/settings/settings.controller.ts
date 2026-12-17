import { Body, Controller, Get, Inject, Param, ParseEnumPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEmail, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { DocumentKind, Prisma, SupportRequestStatus } from '@prisma/client';
import type { Request } from 'express';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { CurrentActor, Public, RequirePermissions, ResponseMessage, StaffOnly } from '../../common/decorators/auth.decorators';
import { Actor, isCustomer, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { paginate, PaginationQueryDto, skipTake } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { RequireFeature } from '../app-config/feature.decorator';

const HEX = /^#[0-9a-fA-F]{6}$/;
const PHONE = /^[+\d][\d\s-]{6,19}$/;

class BrandingDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) tagline?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) logoUrl?: string;
  @ApiPropertyOptional({ description: 'Logo version for dark backgrounds' }) @IsOptional() @IsString() @MaxLength(500) logoLightUrl?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(HEX) primaryColor?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(HEX) secondaryColor?: string;
  @ApiPropertyOptional({ enum: ['ivory', 'noir', 'rose'] }) @IsOptional() @IsIn(['ivory', 'noir', 'rose']) themeId?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) supportPhone?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PHONE) whatsappNumber?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() supportEmail?: string;
  @ApiPropertyOptional() @IsOptional() @IsUrl() websiteUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() socialLinks?: Record<string, string>;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) address?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[0-9A-Z]{15}$/) gstin?: string;
}

class AppSettingDto {
  @ApiProperty({ example: 'payment_reminder_days' }) @Matches(/^[a-z][a-z0-9_]{2,79}$/) key: string;
  @ApiProperty() value: Prisma.InputJsonValue;
}

class TestimonialDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(80) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(80) location?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(500) quote: string;
  @ApiPropertyOptional({ minimum: 1, maximum: 5 }) @IsOptional() @IsInt() @Min(1) @Max(5) rating?: number;
}

class TestimonialsDto {
  @ApiProperty({ type: [TestimonialDto] }) @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => TestimonialDto) items: TestimonialDto[];
}

class AdminNavigationDto {
  @ApiProperty({ description: 'Sidebar group keys in display order; unknown keys are ignored by the console' })
  @IsArray() @ArrayMaxSize(40) @Matches(/^[a-z][a-z0-9-]{1,39}$/, { each: true }) groupOrder: string[];
  @ApiProperty({ description: 'Console paths hidden from the sidebar (pages stay permission-protected)' })
  @IsArray() @ArrayMaxSize(200) @Matches(/^\/admin(\/[a-z0-9-]+)*$/, { each: true }) hiddenItems: string[];
}

class DocumentDto {
  @ApiProperty({ enum: DocumentKind }) @IsEnum(DocumentKind) kind: DocumentKind;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) title: string;
  @ApiProperty({ description: 'Markdown content' }) @IsString() @MinLength(20) @MaxLength(100_000) content: string;
}

class SupportRequestDto {
  @ApiProperty({ enum: ['PAYMENT', 'SCHEME', 'REDEMPTION', 'ACCOUNT', 'OTHER'] }) @IsIn(['PAYMENT', 'SCHEME', 'REDEMPTION', 'ACCOUNT', 'OTHER']) category: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) subject: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(2000) message: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

class SupportQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SupportRequestStatus }) @IsOptional() @IsEnum(SupportRequestStatus) status?: SupportRequestStatus;
}

class SupportStatusDto {
  @ApiProperty({ enum: SupportRequestStatus }) @IsEnum(SupportRequestStatus) status: SupportRequestStatus;
}

const PUBLIC_SETTING_KEYS = ['payment_methods', 'features', 'testimonials'];
/** Keys with their own validated endpoint; the generic setting endpoint refuses them. */
const MANAGED_SETTING_KEYS = ['testimonials', 'admin_navigation'];

@ApiTags('Settings & content')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@Controller()
export class SettingsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantResolver,
    private readonly audit: AuditService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  // ─── Public (branding for the configurable white-label app) ─────────────

  @Get('public/config')
  @Public()
  @ApiOperation({ summary: 'Store branding, contact details, branches and available policies' })
  async publicConfig(@Req() req: Request) {
    const { id } = await this.tenants.fromRequest(req);
    const [tenant, branches, docs, settings] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id } }),
      this.prisma.branch.findMany({ where: { tenantId: id, status: 'ACTIVE', deletedAt: null }, orderBy: { name: 'asc' } }),
      this.prisma.document.findMany({ where: { tenantId: id, publishedAt: { not: null } }, select: { kind: true, title: true }, distinct: ['kind'], orderBy: [{ kind: 'asc' }, { version: 'desc' }] }),
      this.prisma.appSetting.findMany({ where: { tenantId: id, key: { in: PUBLIC_SETTING_KEYS } } }),
    ]);
    const { gstin, status, createdAt, updatedAt, deletedAt, ...brand } = tenant;
    return {
      store: brand,
      branches: branches.map(({ tenantId, createdAt: _c, updatedAt: _u, deletedAt: _d, ...b }) => b),
      documents: docs,
      settings: Object.fromEntries(settings.map((s) => [s.key, s.value])),
      payments: { provider: this.config.payments.provider, keyId: this.config.payments.provider === 'razorpay' ? this.config.payments.key : undefined },
    };
  }

  @Get('public/documents/:kind')
  @Public()
  async document(@Req() req: Request, @Param('kind', new ParseEnumPipe(DocumentKind)) kind: DocumentKind) {
    const { id } = await this.tenants.fromRequest(req);
    const doc = await this.prisma.document.findFirst({ where: { tenantId: id, kind, publishedAt: { not: null } }, orderBy: { version: 'desc' } });
    if (!doc) throw AppException.notFound('Document');
    return doc;
  }

  // ─── Support / contact ───────────────────────────────────────────────

  @Post('support-requests')
  @Public()
  @RequireFeature('CONTACT_US')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ResponseMessage('Thank you. Our team will get back to you shortly.')
  async createSupport(@Req() req: Request, @CurrentActor() actor: Actor | undefined, @Body() dto: SupportRequestDto) {
    if (!actor || !isCustomer(actor)) throw AppException.forbidden('Please sign in to contact support');
    return this.prisma.supportRequest.create({
      data: { tenantId: actor.tenantId, customerId: actor.id, branchId: dto.branchId ?? actor.branchId, category: dto.category, subject: dto.subject, message: dto.message },
    });
  }

  @Get('support-requests')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  async listSupport(@CurrentActor() actor: StaffActor, @Query() q: SupportQueryDto) {
    const where: Prisma.SupportRequestWhereInput = { tenantId: actor.tenantId, ...(actor.branchId && { branchId: actor.branchId }), ...(q.status && { status: q.status }) };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.supportRequest.findMany({ where, include: { customer: { select: { id: true, fullName: true, mobile: true, customerCode: true } } }, orderBy: { createdAt: q.order }, ...skipTake(q) }),
      this.prisma.supportRequest.count({ where }),
    ]);
    return paginate(items, total, q);
  }

  @Patch('support-requests/:id')
  @RequirePermissions(PERMISSIONS.SUPPORT_MANAGE)
  async updateSupport(@CurrentActor() actor: StaffActor, @Param('id') id: string, @Body() dto: SupportStatusDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.supportRequest.findFirst({ where: { id, tenantId: actor.tenantId, ...(actor.branchId && { branchId: actor.branchId }) } });
      if (!before) throw AppException.notFound('Support request');
      const updated = await tx.supportRequest.update({ where: { id }, data: { status: dto.status } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'SUPPORT_REQUEST_UPDATED', entityType: 'SupportRequest', entityId: id, oldValue: { status: before.status }, newValue: { status: updated.status } });
      return updated;
    });
  }

  // ─── Admin settings ──────────────────────────────────────────────────

  @Get('settings')
  @RequirePermissions(PERMISSIONS.SETTINGS_READ)
  async get(@CurrentActor() actor: StaffActor) {
    const [tenant, settings, documents] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } }),
      this.prisma.appSetting.findMany({ where: { tenantId: actor.tenantId }, orderBy: { key: 'asc' } }),
      this.prisma.document.findMany({ where: { tenantId: actor.tenantId }, orderBy: [{ kind: 'asc' }, { version: 'desc' }], select: { id: true, kind: true, title: true, version: true, publishedAt: true, updatedAt: true } }),
    ]);
    return { tenant, settings, documents };
  }

  @Patch('settings/branding')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ResponseMessage('Branding updated')
  async branding(@CurrentActor() actor: StaffActor, @Body() dto: BrandingDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.tenant.findUniqueOrThrow({ where: { id: actor.tenantId } });
      const tenant = await tx.tenant.update({ where: { id: actor.tenantId }, data: dto });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'SETTINGS_UPDATED', entityType: 'Tenant', entityId: actor.tenantId, oldValue: before, newValue: dto });
      return tenant;
    });
  }

  @Put('settings/app')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ResponseMessage('Setting saved')
  async setting(@CurrentActor() actor: StaffActor, @Body() dto: AppSettingDto) {
    if (MANAGED_SETTING_KEYS.includes(dto.key)) throw new AppException('MANAGED_SETTING', 'Use the dedicated endpoint for this setting');
    return this.save(actor, dto.key, dto.value);
  }

  @Get('admin/navigation')
  @StaffOnly()
  @ApiOperation({ summary: 'Store-level sidebar layout for the admin console' })
  async adminNavigation(@CurrentActor() actor: StaffActor) {
    const row = await this.prisma.appSetting.findUnique({ where: { tenantId_key: { tenantId: actor.tenantId, key: 'admin_navigation' } } });
    return (row?.value as { groupOrder: string[]; hiddenItems: string[] } | undefined) ?? { groupOrder: [], hiddenItems: [] };
  }

  @Put('admin/navigation')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ResponseMessage('Sidebar saved')
  saveAdminNavigation(@CurrentActor() actor: StaffActor, @Body() dto: AdminNavigationDto) {
    // The sidebar settings page can never be hidden, so nobody locks themselves out of undoing a change.
    const hiddenItems = [...new Set(dto.hiddenItems)].filter((p) => p !== '/admin/app-control/sidebar' && p !== '/admin');
    return this.save(actor, 'admin_navigation', { groupOrder: [...new Set(dto.groupOrder)], hiddenItems });
  }

  @Put('settings/testimonials')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ResponseMessage('Testimonials saved')
  @ApiOperation({ summary: 'Customer testimonials shown on the app homepage (order preserved)' })
  testimonials(@CurrentActor() actor: StaffActor, @Body() dto: TestimonialsDto) {
    const items = dto.items.map((t) => ({ name: t.name.trim(), location: t.location?.trim() || null, quote: t.quote.trim(), rating: t.rating ?? null }));
    return this.save(actor, 'testimonials', items);
  }

  private save(actor: StaffActor, key: string, value: Prisma.InputJsonValue) {
    const dto = { key, value };
    return this.prisma.runInTransaction(async (tx) => {
      const before = await tx.appSetting.findUnique({ where: { tenantId_key: { tenantId: actor.tenantId, key: dto.key } } });
      const s = await tx.appSetting.upsert({
        where: { tenantId_key: { tenantId: actor.tenantId, key: dto.key } },
        create: { tenantId: actor.tenantId, key: dto.key, value: dto.value },
        update: { value: dto.value },
      });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'SETTINGS_UPDATED', entityType: 'AppSetting', entityId: dto.key, oldValue: before?.value, newValue: dto.value });
      return s;
    });
  }

  @Post('settings/documents')
  @RequirePermissions(PERMISSIONS.SETTINGS_MANAGE)
  @ResponseMessage('Document published')
  @ApiOperation({ summary: 'Publish a new version of a policy document (previous versions are kept)' })
  async publishDocument(@CurrentActor() actor: StaffActor, @Body() dto: DocumentDto) {
    return this.prisma.runInTransaction(async (tx) => {
      const latest = await tx.document.findFirst({ where: { tenantId: actor.tenantId, kind: dto.kind }, orderBy: { version: 'desc' } });
      const doc = await tx.document.create({ data: { tenantId: actor.tenantId, kind: dto.kind, title: dto.title, content: dto.content, version: (latest?.version ?? 0) + 1, publishedAt: new Date() } });
      await this.audit.record(tx, { tenantId: actor.tenantId, actor, action: 'DOCUMENT_PUBLISHED', entityType: 'Document', entityId: doc.id, newValue: { kind: doc.kind, version: doc.version } });
      return doc;
    });
  }
}
