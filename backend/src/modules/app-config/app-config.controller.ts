import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsIn, IsInt, IsObject, IsOptional, IsString, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { FeatureVisibility } from '@prisma/client';
import type { Request } from 'express';
import { CurrentActor, Public, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, StaffActor } from '../../common/context/actor';
import { PERMISSIONS } from '../../common/rbac';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantResolver } from '../tenants/tenant-resolver.service';
import { AppConfigService } from './app-config.service';
import { BannersService } from './banners.service';

class UpdateFeatureDto {
  @ApiPropertyOptional({ enum: FeatureVisibility }) @IsOptional() @IsEnum(FeatureVisibility) visibility?: FeatureVisibility;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(80) featureName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) description?: string;
}

class BranchOverrideDto {
  @ApiProperty({ enum: FeatureVisibility, nullable: true, description: 'null removes the override (branch inherits the tenant setting)' })
  @IsOptional()
  @IsEnum(FeatureVisibility)
  visibility: FeatureVisibility | null;
}

class NavItemDto {
  @ApiProperty() @IsString() @MaxLength(40) featureKey: string;
  @ApiPropertyOptional({ enum: ['BOTTOM', 'MENU', 'NONE'] }) @IsOptional() @IsIn(['BOTTOM', 'MENU', 'NONE']) navPlacement?: 'BOTTOM' | 'MENU' | 'NONE';
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString() @MaxLength(40) navLabel?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) displayOrder?: number;
}

class NavigationDto {
  @ApiProperty({ type: [NavItemDto] }) @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => NavItemDto) items: NavItemDto[];
}

class HomepageItemDto {
  @ApiProperty() @IsString() @MaxLength(40) key: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsObject() config?: Record<string, unknown>;
}

class HomepageDto {
  @ApiProperty({ type: [HomepageItemDto] }) @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => HomepageItemDto) sections: HomepageItemDto[];
}

const SHOP_LABELS = ['Shop', 'Shopping'];

@ApiTags('Customer app configuration')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Store-Id', required: false })
@Controller()
export class AppConfigController {
  constructor(
    private readonly config: AppConfigService,
    private readonly banners: BannersService,
    private readonly tenants: TenantResolver,
    private readonly prisma: PrismaService,
  ) {}

  /** Tenant + the customer's branch (so branch-level overrides apply once signed in). */
  private async scope(req: Request & { actor?: Actor }) {
    const tenant = await this.tenants.fromRequest(req);
    const branchId = req.actor?.type === 'customer' ? req.actor.branchId : null;
    return { tenantId: tenant.id, branchId };
  }

  // ─── Customer app ────────────────────────────────────────────────────────

  @Get('app-config')
  @Public()
  @ApiOperation({ summary: 'Everything the customer app needs to build its UI: store, features, navigation, homepage, banners' })
  async all(@Req() req: Request & { actor?: Actor }) {
    const { tenantId, branchId } = await this.scope(req);
    const [tenant, settings, features, navigation, homepage, banners] = await Promise.all([
      this.prisma.tenant.findUniqueOrThrow({ where: { id: tenantId } }),
      this.prisma.appSetting.findMany({ where: { tenantId, key: { in: ['shop_label', 'currency', 'default_branch_id'] } } }),
      this.config.featureMap(tenantId, branchId),
      this.config.navigation(tenantId, branchId),
      this.config.homepage(tenantId, branchId),
      this.banners.active(tenantId),
    ]);
    const s = Object.fromEntries(settings.map((x) => [x.key, x.value]));
    const shopLabel = SHOP_LABELS.includes(String(s.shop_label)) ? String(s.shop_label) : 'Shop';
    return {
      store: {
        name: tenant.name, tagline: tenant.tagline, logoUrl: tenant.logoUrl, logoLightUrl: tenant.logoLightUrl, primaryColor: tenant.primaryColor, secondaryColor: tenant.secondaryColor,
        themeId: tenant.themeId, supportPhone: tenant.supportPhone, whatsappNumber: tenant.whatsappNumber, supportEmail: tenant.supportEmail,
        websiteUrl: tenant.websiteUrl, socialLinks: tenant.socialLinks, address: tenant.address,
      },
      currency: typeof s.currency === 'string' ? s.currency : 'INR',
      defaultBranchId: typeof s.default_branch_id === 'string' ? s.default_branch_id : null,
      shopLabel,
      features,
      // "Shop" or "Shopping", unless the admin gave the menu entry a custom label
      navigation: navigation.map((n) => (n.key === 'SHOP' && n.label === 'Shop' ? { ...n, label: shopLabel } : n)),
      homepage,
      banners,
    };
  }

  @Get('app-config/features')
  @Public()
  @ApiOperation({ summary: 'Enabled customer app features, e.g. { "home": true, "shop": false }' })
  async features(@Req() req: Request & { actor?: Actor }) {
    const { tenantId, branchId } = await this.scope(req);
    return this.config.featureMap(tenantId, branchId);
  }

  @Get('app-config/navigation')
  @Public()
  async navigation(@Req() req: Request & { actor?: Actor }) {
    const { tenantId, branchId } = await this.scope(req);
    return this.config.navigation(tenantId, branchId);
  }

  @Get('app-config/homepage')
  @Public()
  async homepage(@Req() req: Request & { actor?: Actor }) {
    const { tenantId, branchId } = await this.scope(req);
    return this.config.homepage(tenantId, branchId);
  }

  // ─── Admin ───────────────────────────────────────────────────────────────

  @Get('admin/app-config/features')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_READ)
  adminFeatures(@CurrentActor() actor: StaffActor) {
    return this.config.adminFeatures(actor.tenantId);
  }

  @Patch('admin/app-config/features/:featureKey')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_UPDATE)
  @ResponseMessage('Feature updated')
  updateFeature(@CurrentActor() actor: StaffActor, @Param('featureKey') featureKey: string, @Body() dto: UpdateFeatureDto) {
    return this.config.updateFeature(actor, featureKey.toUpperCase(), dto);
  }

  @Put('admin/app-config/features/:featureKey/branches/:branchId')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_UPDATE)
  @ResponseMessage('Branch setting saved')
  branchOverride(@CurrentActor() actor: StaffActor, @Param('featureKey') featureKey: string, @Param('branchId', ParseUUIDPipe) branchId: string, @Body() dto: BranchOverrideDto) {
    return this.config.setBranchOverride(actor, featureKey.toUpperCase(), branchId, dto.visibility ?? null);
  }

  @Patch('admin/app-config/navigation')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_UPDATE)
  @ResponseMessage('Navigation saved')
  updateNavigation(@CurrentActor() actor: StaffActor, @Body() dto: NavigationDto) {
    return this.config.updateNavigation(actor, dto.items);
  }

  @Get('admin/app-config/homepage')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_READ)
  adminHomepage(@CurrentActor() actor: StaffActor) {
    return this.config.adminHomepage(actor.tenantId);
  }

  @Patch('admin/app-config/homepage')
  @RequirePermissions(PERMISSIONS.APP_FEATURES_UPDATE)
  @ResponseMessage('Homepage saved')
  updateHomepage(@CurrentActor() actor: StaffActor, @Body() dto: HomepageDto) {
    return this.config.updateHomepage(actor, dto.sections);
  }
}
