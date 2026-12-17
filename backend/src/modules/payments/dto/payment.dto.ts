import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { PaymentChannel, PaymentMethod, PaymentStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreatePaymentDto {
  @ApiProperty() @IsUUID() installmentId: string;
  @ApiPropertyOptional({ description: 'Alternative to the Idempotency-Key header' })
  @IsOptional() @IsString() @Matches(/^[\w-]{8,100}$/) idempotencyKey?: string;
}

export class VerifyCheckoutDto {
  @ApiProperty() @IsString() @MaxLength(100) providerPaymentId: string;
  @ApiProperty() @IsString() @MaxLength(100) providerOrderId: string;
  @ApiProperty() @IsString() @MaxLength(200) signature: string;
}

export class SandboxSimulateDto {
  @ApiProperty({ enum: ['success', 'failure'] }) @IsIn(['success', 'failure']) outcome: 'success' | 'failure';
  @ApiProperty({ enum: ['UPI', 'CARD', 'NET_BANKING', 'WALLET'] }) @IsIn(['UPI', 'CARD', 'NET_BANKING', 'WALLET']) method: PaymentMethod;
}

export class RecordCounterPaymentDto {
  @ApiProperty() @IsUUID() installmentId: string;
  @ApiProperty({ enum: ['CASH', 'CARD', 'UPI', 'BANK_TRANSFER'] }) @IsIn(['CASH', 'CARD', 'UPI', 'BANK_TRANSFER']) method: PaymentMethod;
  @ApiPropertyOptional({ description: 'POS slip / UTR / bank reference' }) @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class RefundPaymentDto {
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) reason: string;
}

export class PaymentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PaymentStatus }) @IsOptional() @IsEnum(PaymentStatus) status?: PaymentStatus;
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @ApiPropertyOptional({ enum: PaymentChannel }) @IsOptional() @IsEnum(PaymentChannel) channel?: PaymentChannel;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() enrollmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsIn(['true', 'false']) requiresAttention?: string;
}
