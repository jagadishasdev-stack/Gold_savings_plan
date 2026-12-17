import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaymentMethod } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export const REPORT_TYPES = [
  'customers', 'collections', 'schemes', 'installments', 'payments', 'pending-payments', 'redemptions', 'branches', 'gold-rates', 'audit',
  'orders', 'products', 'inventory',
  'enrollments', 'ledger', 'monthly', 'gold-accumulation', 'family-groups', 'family-contributions', 'family-members', 'family-rewards',
] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export class ReportQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: PaymentMethod }) @IsOptional() @IsEnum(PaymentMethod) method?: PaymentMethod;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(40) status?: string;
}
