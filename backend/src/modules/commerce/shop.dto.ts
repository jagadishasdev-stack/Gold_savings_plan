import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsBooleanString, IsDateString, IsEnum, IsIn, IsInt, IsNumberString, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { FulfilmentType, MetalType, OrderPaymentStatus, OrderStatus, PaymentMethod } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const PRODUCT_SORTS = ['newest', 'price_asc', 'price_desc', 'featured', 'popular'] as const;

export class ShopProductQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() categoryId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() collectionId?: string;
  @ApiPropertyOptional({ enum: MetalType }) @IsOptional() @IsEnum(MetalType) metal?: MetalType;
  @ApiPropertyOptional({ example: '22K' }) @IsOptional() @IsString() @MaxLength(16) purity?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumberString() minPrice?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumberString() maxPrice?: string;
  @ApiPropertyOptional({ enum: PRODUCT_SORTS }) @IsOptional() @IsIn(PRODUCT_SORTS) sort?: (typeof PRODUCT_SORTS)[number];
  @ApiPropertyOptional() @IsOptional() @IsBooleanString() featured?: string;
  @ApiPropertyOptional() @IsOptional() @IsBooleanString() newArrival?: string;
  @ApiPropertyOptional() @IsOptional() @IsBooleanString() bestSeller?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

export class CartItemDto {
  @ApiProperty() @IsUUID() productId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() variantId?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsInt() @Min(1) @Max(20) quantity: number = 1;
}

export class CartQuantityDto {
  @ApiProperty() @IsInt() @Min(1) @Max(20) quantity: number;
}

export class AddressDto {
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(160) fullName: string;
  @ApiProperty() @Matches(/^(\+?91)?[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) mobile: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(3) @MaxLength(200) line1: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(200) line2?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(trim) @IsString() @MaxLength(200) landmark?: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) city: string;
  @ApiProperty() @Transform(trim) @IsString() @MinLength(2) @MaxLength(100) state: string;
  @ApiProperty() @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid 6-digit PIN code' }) pincode: string;
}

export class CheckoutDto {
  @ApiProperty({ enum: FulfilmentType }) @IsEnum(FulfilmentType) fulfilment: FulfilmentType;
  @ApiPropertyOptional({ description: 'Showroom for pickup (defaults to the customer branch)' }) @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ type: AddressDto, description: 'Required for DELIVERY' }) @IsOptional() @ValidateNested() @Type(() => AddressDto) address?: AddressDto;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiPropertyOptional({ description: 'Coupon code; validated and applied server-side' }) @IsOptional() @IsString() @MinLength(3) @MaxLength(40) couponCode?: string;
}

export class CouponCheckDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(40) code: string;
}

export class CouponDto {
  @ApiProperty({ example: 'DIWALI500' }) @IsString() @Matches(/^[A-Za-z0-9_-]{3,40}$/, { message: 'Use 3-40 letters, digits, - or _' }) code: string;
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(300) description: string;
  @ApiProperty({ enum: ['PERCENT', 'FLAT'] }) @IsIn(['PERCENT', 'FLAT']) discountType: 'PERCENT' | 'FLAT';
  @ApiProperty({ example: '500' }) @Matches(/^\d{1,10}(\.\d{1,2})?$/) discountValue: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) maxDiscount?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{1,10}(\.\d{1,2})?$/) minOrderValue?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(1000000) usageLimit?: number;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @IsInt() @Min(1) @Max(1000) perCustomerLimit?: number;
  @ApiProperty() @IsDateString() validFrom: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() validTo?: string;
  @ApiProperty() @IsBoolean() active: boolean;
}

export class CancelOrderDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class OrderQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: OrderStatus }) @IsOptional() @IsEnum(OrderStatus) status?: OrderStatus;
  @ApiPropertyOptional({ enum: OrderPaymentStatus }) @IsOptional() @IsEnum(OrderPaymentStatus) paymentStatus?: OrderPaymentStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

export class OrderStatusDto {
  @ApiProperty({ enum: OrderStatus }) @IsEnum(OrderStatus) status: OrderStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class OrderPaymentDto {
  @ApiProperty({ enum: ['PAID', 'REFUNDED'] }) @IsIn(['PAID', 'REFUNDED']) status: 'PAID' | 'REFUNDED';
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @ApiPropertyOptional({ description: 'POS slip, UPI reference or invoice number' }) @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) note?: string;
}
