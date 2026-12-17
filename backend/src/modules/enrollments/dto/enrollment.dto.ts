import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Equals, IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { EnrollmentStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

export class CreateEnrollmentDto {
  @ApiProperty() @IsUUID() schemeId: string;

  @ApiProperty({ example: '5000' })
  @IsString()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/, { message: 'Enter a valid amount' })
  installmentAmount: string;

  @ApiProperty({ description: 'Must be true: customer accepted the terms shown' })
  @IsBoolean()
  @Equals(true, { message: 'You must accept the Terms & Conditions' })
  acceptTerms: boolean;

  @ApiProperty({ description: 'Terms version the customer reviewed' }) @IsInt() @Min(1) termsVersion: number;

  @ApiPropertyOptional({ description: 'Staff only: enroll on behalf of this customer' }) @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional({ description: 'Branch servicing the enrollment' }) @IsOptional() @IsUUID() branchId?: string;
}

export class EnrollmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: EnrollmentStatus }) @IsOptional() @IsEnum(EnrollmentStatus) status?: EnrollmentStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

export class CancelEnrollmentDto {
  @ApiProperty() @IsString() @MaxLength(500) reason: string;
}

export class FlexibleContributionDto {
  @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
  @Matches(/^[\w-]{8,100}$/) idempotencyKey: string;
}
