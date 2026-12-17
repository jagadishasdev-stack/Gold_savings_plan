import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { AdjustmentStatus, LedgerDirection, LedgerEntryType } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class LedgerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() enrollmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional({ enum: LedgerEntryType }) @IsOptional() @IsEnum(LedgerEntryType) type?: LedgerEntryType;
  @ApiPropertyOptional({ enum: LedgerDirection }) @IsOptional() @IsEnum(LedgerDirection) direction?: LedgerDirection;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

export class StatementQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() enrollmentId?: string;
  @ApiPropertyOptional({ description: 'Staff only' }) @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
  @ApiPropertyOptional({ enum: ['pdf', 'csv'], default: 'pdf' }) @IsOptional() @IsIn(['pdf', 'csv']) format: 'pdf' | 'csv' = 'pdf';
}

export class CreateAdjustmentDto {
  @ApiProperty() @IsUUID() enrollmentId: string;
  @ApiProperty({ enum: LedgerDirection }) @IsEnum(LedgerDirection) direction: LedgerDirection;
  @ApiProperty({ example: '250.00' }) @IsString() @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(500) reason: string;
}

export class ReviewAdjustmentDto {
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) action: 'APPROVE' | 'REJECT';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) notes?: string;
}

export class AdjustmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AdjustmentStatus }) @IsOptional() @IsEnum(AdjustmentStatus) status?: AdjustmentStatus;
}
