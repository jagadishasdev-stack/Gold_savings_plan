import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsBoolean, IsBooleanString, IsDecimal, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { InventoryMovementType, MetalType, PricingMode, ProductStatus, RecordStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const MONEY = { decimal_digits: '0,2', force_decimal: false };
const WEIGHT = { decimal_digits: '0,3', force_decimal: false };
const PATH_OR_URL = /^(https?:\/\/|\/)[^\s]{1,499}$/;
const toStr = ({ value }: { value: unknown }) => (typeof value === 'number' ? String(value) : value === '' ? undefined : value);
const upper = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value);

// ─── Categories & collections ───────────────────────────────────────────────

export class CategoryDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(120) name: string;
  @ApiPropertyOptional({ description: 'Parent category for sub-categories' }) @IsOptional() @IsUUID() parentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) imageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() parentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) imageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

export class CollectionDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) imageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

export class UpdateCollectionDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) imageUrl?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

// ─── Products ───────────────────────────────────────────────────────────────

export class ProductDto {
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(200) name: string;
  @ApiProperty({ example: 'NK-22K-0142' }) @Transform(upper) @Matches(/^[A-Z0-9][A-Z0-9._/-]{1,59}$/, { message: 'SKU: letters, digits and . _ / - only' }) sku: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() subcategoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() collectionId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) shortDescription?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20_000) description?: string;
  @ApiPropertyOptional({ enum: MetalType }) @IsOptional() @IsEnum(MetalType) metal?: MetalType;
  @ApiPropertyOptional({ example: '22K' }) @IsOptional() @IsString() @MaxLength(16) purity?: string | null;
  @ApiPropertyOptional({ example: '12.450' }) @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) grossWeight?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) netWeight?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) stoneWeight?: string | null;
  @ApiPropertyOptional({ enum: PricingMode }) @IsOptional() @IsEnum(PricingMode) pricingMode?: PricingMode;
  @ApiPropertyOptional({ description: 'Percent of metal value' }) @IsOptional() @Transform(toStr) @IsDecimal(MONEY) wastagePercent?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) makingCharges?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) stoneCharges?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) otherCharges?: string;
  @ApiPropertyOptional({ default: '3' }) @IsOptional() @Transform(toStr) @IsDecimal(MONEY) taxPercent?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) mrp?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) offerPrice?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) videoUrl?: string | null;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) tags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFeatured?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isNewArrival?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isBestSeller?: boolean;
  @ApiPropertyOptional({ description: 'Customer visibility switch' }) @IsOptional() @IsBoolean() visible?: boolean;
  @ApiPropertyOptional({ enum: ProductStatus }) @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @ApiPropertyOptional({ description: 'Opening stock (create only)' }) @IsOptional() @IsInt() @Min(0) @Max(100_000) stockQuantity?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(10_000) lowStockThreshold?: number;
}

export class UpdateProductDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(2) @MaxLength(200) name?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(upper) @Matches(/^[A-Z0-9][A-Z0-9._/-]{1,59}$/) sku?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() subcategoryId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() collectionId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(300) shortDescription?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20_000) description?: string | null;
  @ApiPropertyOptional({ enum: MetalType }) @IsOptional() @IsEnum(MetalType) metal?: MetalType;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(16) purity?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) grossWeight?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) netWeight?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) stoneWeight?: string | null;
  @ApiPropertyOptional({ enum: PricingMode }) @IsOptional() @IsEnum(PricingMode) pricingMode?: PricingMode;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) wastagePercent?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) makingCharges?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) stoneCharges?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) otherCharges?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) taxPercent?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) mrp?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(MONEY) offerPrice?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(PATH_OR_URL) videoUrl?: string | null;
  @ApiPropertyOptional({ isArray: true }) @IsOptional() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(40, { each: true }) tags?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFeatured?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isNewArrival?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isBestSeller?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() visible?: boolean;
  @ApiPropertyOptional({ enum: ProductStatus }) @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

export class ProductQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ProductStatus }) @IsOptional() @IsEnum(ProductStatus) status?: ProductStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() collectionId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ enum: ['LOW', 'OUT'] }) @IsOptional() @IsIn(['LOW', 'OUT']) stock?: 'LOW' | 'OUT';
  @ApiPropertyOptional() @IsOptional() @IsBooleanString() featured?: string;
}

export class ProductImageItemDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() id?: string;
  @ApiProperty() @Matches(PATH_OR_URL) url: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) alt?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPrimary?: boolean;
}

export class ProductImagesDto {
  @ApiProperty({ type: [ProductImageItemDto], description: 'Full ordered list; images left out are deleted' })
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => ProductImageItemDto)
  images: ProductImageItemDto[];
}

export class VariantItemDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() id?: string;
  @ApiProperty() @Transform(upper) @Matches(/^[A-Z0-9][A-Z0-9._/-]{1,59}$/) sku: string;
  @ApiProperty({ example: 'Size 12' }) @IsString() @MinLength(1) @MaxLength(80) name: string;
  @ApiPropertyOptional() @IsOptional() @Transform(toStr) @IsDecimal(WEIGHT) netWeight?: string | null;
  @ApiPropertyOptional({ description: 'Added to the product price (may be negative)' }) @IsOptional() @Transform(toStr) @Matches(/^-?\d{1,10}(\.\d{1,2})?$/) priceAdjustment?: string;
  @ApiPropertyOptional({ enum: RecordStatus }) @IsOptional() @IsEnum(RecordStatus) status?: RecordStatus;
}

export class ProductVariantsDto {
  @ApiProperty({ type: [VariantItemDto], description: 'Full list; variants left out are deactivated' })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => VariantItemDto)
  variants: VariantItemDto[];
}

// ─── Inventory ──────────────────────────────────────────────────────────────

export class StockAdjustmentDto {
  @ApiProperty() @IsUUID() productId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() variantId?: string;
  @ApiProperty({ enum: ['RESTOCK', 'ADJUSTMENT'] }) @IsIn(['RESTOCK', 'ADJUSTMENT']) type: Extract<InventoryMovementType, 'RESTOCK' | 'ADJUSTMENT'>;
  @ApiProperty({ description: 'Signed change, e.g. 5 or -1' }) @IsInt() @Min(-10_000) @Max(10_000) quantity: number;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(300) reason: string;
}

export class StockThresholdDto {
  @ApiProperty() @IsInt() @Min(0) @Max(10_000) lowStockThreshold: number;
}

export class InventoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['LOW', 'OUT'] }) @IsOptional() @IsIn(['LOW', 'OUT']) stock?: 'LOW' | 'OUT';
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() productId?: string;
}
