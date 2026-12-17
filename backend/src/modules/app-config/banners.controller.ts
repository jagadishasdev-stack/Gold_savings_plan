import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { BannerStatus } from '@prisma/client';
import { CurrentActor, RequirePermissions, ResponseMessage, StaffOnly } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, storeUpload } from '../../common/utils/uploads';
import { AuditService } from '../audit-logs/audit.service';
import { BannersService } from './banners.service';

const URL_OR_PATH = /^(https?:\/\/|\/)[^\s]{1,499}$/;

class BannerDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) title?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) subtitle?: string;
  @ApiProperty() @IsString() @MaxLength(500) imageUrl: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) mobileImageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) desktopImageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) ctaText?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) ctaLink?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startsAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endsAt?: string;
  @ApiPropertyOptional({ enum: BannerStatus }) @IsOptional() @IsEnum(BannerStatus) status?: BannerStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) priority?: number;
}

class UpdateBannerDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(160) title?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(240) subtitle?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) mobileImageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) desktopImageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) ctaText?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) ctaLink?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() startsAt?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() endsAt?: string | null;
  @ApiPropertyOptional({ enum: BannerStatus }) @IsOptional() @IsEnum(BannerStatus) status?: BannerStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) priority?: number;
}

class BannerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: BannerStatus }) @IsOptional() @IsEnum(BannerStatus) status?: BannerStatus;
}

class UploadQueryDto {
  @ApiProperty({ enum: ['products', 'banners', 'content'] }) @IsIn(['products', 'banners', 'content']) folder: 'products' | 'banners' | 'content';
}

function checkLinks(dto: { imageUrl?: string | null; mobileImageUrl?: string | null; desktopImageUrl?: string | null; ctaLink?: string | null }) {
  for (const [k, v] of Object.entries(dto)) {
    if (['imageUrl', 'mobileImageUrl', 'desktopImageUrl', 'ctaLink'].includes(k) && v && !URL_OR_PATH.test(v)) {
      throw new AppException('VALIDATION_ERROR', 'Links must be an app path (/shop) or an http(s) URL', 400, [{ field: k, messages: ['Invalid link'] }]);
    }
  }
}

@ApiTags('Banners & media')
@ApiBearerAuth()
@Controller()
export class BannersController {
  constructor(private readonly banners: BannersService, private readonly audit: AuditService) {}

  // Customers receive active banners through GET /app-config.

  @Get('admin/banners')
  @RequirePermissions(PERMISSIONS.BANNERS_MANAGE)
  list(@CurrentActor() actor: StaffActor, @Query() q: BannerQueryDto) {
    return this.banners.list(actor.tenantId, q);
  }

  @Post('admin/banners')
  @RequirePermissions(PERMISSIONS.BANNERS_MANAGE)
  @ResponseMessage('Banner created')
  create(@CurrentActor() actor: StaffActor, @Body() dto: BannerDto) {
    checkLinks(dto);
    return this.banners.create(actor, dto);
  }

  @Patch('admin/banners/:id')
  @RequirePermissions(PERMISSIONS.BANNERS_MANAGE)
  @ResponseMessage('Banner updated')
  update(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateBannerDto) {
    checkLinks(dto);
    return this.banners.update(actor, id, dto);
  }

  @Delete('admin/banners/:id')
  @RequirePermissions(PERMISSIONS.BANNERS_MANAGE)
  @ResponseMessage('Banner deleted')
  remove(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) {
    return this.banners.remove(actor, id);
  }

  /** Image upload for products, banners and content pages. Returns the public URL to store on the record. */
  @Post('admin/uploads/image')
  @HttpCode(201)
  @StaffOnly()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } }))
  async uploadImage(@CurrentActor() actor: StaffActor, @Query() q: UploadQueryDto, @UploadedFile() file?: Express.Multer.File) {
    this.assertCanUpload(actor, q.folder);
    const url = await storeUpload(file, q.folder, 'image');
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'IMAGE_UPLOADED', entityType: 'Upload', newValue: { url, folder: q.folder } });
    return { url };
  }

  @Post('admin/uploads/video')
  @HttpCode(201)
  @StaffOnly()
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_VIDEO_BYTES, files: 1 } }))
  async uploadVideo(@CurrentActor() actor: StaffActor, @UploadedFile() file?: Express.Multer.File) {
    this.assertCanUpload(actor, 'products');
    const url = await storeUpload(file, 'products', 'video');
    await this.audit.record(null, { tenantId: actor.tenantId, actor, action: 'VIDEO_UPLOADED', entityType: 'Upload', newValue: { url, folder: 'products' } });
    return { url };
  }

  private assertCanUpload(actor: StaffActor, folder: string) {
    const need = { products: [PERMISSIONS.PRODUCTS_CREATE, PERMISSIONS.PRODUCTS_UPDATE], banners: [PERMISSIONS.BANNERS_MANAGE, PERMISSIONS.OFFERS_MANAGE], content: [PERMISSIONS.CONTENT_MANAGE, PERMISSIONS.SETTINGS_MANAGE] }[folder] ?? [];
    if (!need.some((p) => actor.permissions.includes(p))) throw AppException.forbidden();
  }
}
