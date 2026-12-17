import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsDateString, IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Min, MaxLength } from 'class-validator';
import { RedemptionStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export class CreateRedemptionDto {
  @ApiProperty() @IsUUID() enrollmentId: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() preferredBranchId?: string;
  @ApiPropertyOptional({ description: 'Preferred showroom visit date (YYYY-MM-DD)' }) @IsOptional() @IsDateString() preferredDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export const REDEMPTION_ACTIONS = ['REVIEW', 'APPROVE', 'REJECT', 'COMPLETE', 'CANCEL'] as const;
export type RedemptionAction = (typeof REDEMPTION_ACTIONS)[number];

export class UpdateRedemptionDto {
  @ApiProperty({ enum: REDEMPTION_ACTIONS }) @IsIn(REDEMPTION_ACTIONS) action: RedemptionAction;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
  @ApiPropertyOptional({ description: 'Jewellery invoice number (required to complete)' }) @IsOptional() @IsString() @MaxLength(80) invoiceReference?: string;
}

export class CreateErpSaleDto {
  @ApiProperty({ description: 'ERP Article_Number(s) of the real jewellery the customer is taking', type: [String] })
  @IsArray() @ArrayMinSize(1) @IsString({ each: true })
  articleNumbers: string[];

  @ApiPropertyOptional({ description: 'Extra cash the customer is paying on top of the redemption value, if the items are worth more' })
  @IsOptional() @IsNumber() @Min(0)
  additionalCashPaid?: number;
}

export class RedemptionQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: RedemptionStatus }) @IsOptional() @IsEnum(RedemptionStatus) status?: RedemptionStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
}
