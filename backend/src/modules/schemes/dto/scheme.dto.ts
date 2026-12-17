import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize, IsArray, IsIn, IsBoolean, IsDateString, IsEnum, IsInt, IsNumberString, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested,
} from 'class-validator';
import { BenefitType, InstallmentFrequency, SchemeStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class SchemeBenefitDto {
  @ApiProperty({ enum: BenefitType }) @IsEnum(BenefitType) type: BenefitType;
  @ApiProperty() @IsString() @Transform(trim) @MinLength(2) @MaxLength(160) title: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(600) description?: string;
  @ApiProperty({ example: '1', description: 'Installments / percent / amount depending on type' })
  @IsNumberString() @Matches(/^\d{1,10}(\.\d{1,4})?$/) value: string;
}

export class SchemeTermDto {
  @ApiProperty() @IsString() @Transform(trim) @MinLength(3) @MaxLength(2000) content: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isImportant?: boolean;
}

export class SchemeFaqDto {
  @ApiProperty() @IsString() @Transform(trim) @MinLength(3) @MaxLength(300) question: string;
  @ApiProperty() @IsString() @Transform(trim) @MinLength(3) @MaxLength(3000) answer: string;
}

export class CreateSchemeDto {
  @ApiPropertyOptional({ enum: ['MONEY_SAVINGS', 'GOLD_WEIGHT_ACCUMULATION'] }) @IsOptional() @IsIn(['MONEY_SAVINGS', 'GOLD_WEIGHT_ACCUMULATION']) accountingMode?: string;
  @ApiPropertyOptional({ enum: ['K18', 'K22', 'K24'] }) @IsOptional() @IsIn(['K18', 'K22', 'K24']) goldPurity?: 'K18' | 'K22' | 'K24' | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(['FIXED_INSTALLMENT','FLEXIBLE_CONTRIBUTION','ONE_TIME','RECURRING','FAMILY_SHARED']) contributionModel?: string;
  @ApiPropertyOptional({ description: 'Branches offering the scheme; empty = all' }) @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) branchIds?: string[];
  @ApiPropertyOptional({ default: true }) @IsOptional() @IsBoolean() visibleToCustomers?: boolean;
  @ApiProperty({ example: 'GS11' }) @IsString() @Matches(/^[A-Z0-9-]{2,32}$/, { message: 'Code must be 2-32 uppercase letters, digits or -' }) code: string;
  @ApiProperty() @IsString() @Transform(trim) @MinLength(3) @MaxLength(160) name: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) tagline?: string;
  @ApiProperty() @IsString() @MinLength(10) @MaxLength(5000) description: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @ApiProperty({ enum: InstallmentFrequency }) @IsEnum(InstallmentFrequency) frequency: InstallmentFrequency;
  @ApiProperty({ example: 11 }) @IsInt() @Min(1) @Max(120) installmentCount: number;
  @ApiProperty({ example: '5000' }) @IsString() @Matches(MONEY) installmentAmount: string;
  @ApiProperty({ example: '1000' }) @IsString() @Matches(MONEY) minInstallmentAmount: string;
  @ApiProperty({ example: '100000' }) @IsString() @Matches(MONEY) maxInstallmentAmount: string;
  @ApiProperty({ example: '500' }) @IsString() @Matches(MONEY) amountStep: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) gracePeriodDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(365) maturityExtraDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) redemptionWindowDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowPrematureRedemption?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(120) minInstallmentsForPremature?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) eligibility?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() enrollmentStartDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() enrollmentEndDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFeatured?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) sortOrder?: number;

  @ApiProperty({ type: [SchemeBenefitDto] }) @ValidateNested({ each: true }) @Type(() => SchemeBenefitDto) @ArrayMaxSize(20) benefits: SchemeBenefitDto[];
  @ApiProperty({ type: [SchemeTermDto] }) @ValidateNested({ each: true }) @Type(() => SchemeTermDto) @ArrayMaxSize(50) terms: SchemeTermDto[];
  @ApiPropertyOptional({ type: [SchemeFaqDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => SchemeFaqDto) @ArrayMaxSize(30) faqs?: SchemeFaqDto[];
}

export class UpdateSchemeDto implements Partial<CreateSchemeDto> {
  @ApiPropertyOptional({ enum: ['MONEY_SAVINGS', 'GOLD_WEIGHT_ACCUMULATION'] }) @IsOptional() @IsIn(['MONEY_SAVINGS', 'GOLD_WEIGHT_ACCUMULATION']) accountingMode?: string;
  @ApiPropertyOptional({ enum: ['K18', 'K22', 'K24'] }) @IsOptional() @IsIn(['K18', 'K22', 'K24']) goldPurity?: 'K18' | 'K22' | 'K24' | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(['FIXED_INSTALLMENT','FLEXIBLE_CONTRIBUTION','ONE_TIME','RECURRING','FAMILY_SHARED']) contributionModel?: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) branchIds?: string[];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() visibleToCustomers?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @Transform(trim) @MinLength(3) @MaxLength(160) name?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) tagline?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MinLength(10) @MaxLength(5000) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) imageUrl?: string;
  @ApiPropertyOptional({ enum: InstallmentFrequency }) @IsOptional() @IsEnum(InstallmentFrequency) frequency?: InstallmentFrequency;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(120) installmentCount?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(MONEY) installmentAmount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(MONEY) minInstallmentAmount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(MONEY) maxInstallmentAmount?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Matches(MONEY) amountStep?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) gracePeriodDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(365) maturityExtraDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(3650) redemptionWindowDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() allowPrematureRedemption?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(120) minInstallmentsForPremature?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(3000) eligibility?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() enrollmentStartDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() enrollmentEndDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isFeatured?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000) sortOrder?: number;
  @ApiPropertyOptional({ type: [SchemeBenefitDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => SchemeBenefitDto) @ArrayMaxSize(20) benefits?: SchemeBenefitDto[];
  @ApiPropertyOptional({ type: [SchemeTermDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => SchemeTermDto) @ArrayMaxSize(50) terms?: SchemeTermDto[];
  @ApiPropertyOptional({ type: [SchemeFaqDto] }) @IsOptional() @ValidateNested({ each: true }) @Type(() => SchemeFaqDto) @ArrayMaxSize(30) faqs?: SchemeFaqDto[];
}

export class SchemeStatusDto {
  @ApiProperty({ enum: SchemeStatus }) @IsEnum(SchemeStatus) status: SchemeStatus;
}

export class SchemeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: SchemeStatus }) @IsOptional() @IsEnum(SchemeStatus) status?: SchemeStatus;
}

export class SchemeQuoteQueryDto {
  @ApiPropertyOptional({ example: '5000' }) @IsOptional() @IsString() @Matches(MONEY) amount?: string;
}
