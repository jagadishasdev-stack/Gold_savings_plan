import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { Equals, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { CustomerStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const clean = ({ value }: { value: unknown }) => (typeof value === 'string' ? (value.trim() === '' ? undefined : value.trim()) : value);
const NAME = /^[\p{L}\p{M} .'-]+$/u;

export class AddressDto {
  @ApiProperty() @IsString() @MinLength(3) @MaxLength(200) line1: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) line2?: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) city: string;
  @ApiProperty() @IsString() @MinLength(2) @MaxLength(100) state: string;
  @ApiProperty() @Matches(/^[1-9]\d{5}$/) pincode: string;
}

export class CreateCustomerDto {
  @ApiProperty() @IsString() @Transform(clean) @MinLength(2) @MaxLength(160) @Matches(NAME, { message: 'Enter a valid name' }) fullName: string;
  @ApiProperty() @IsString() @Matches(/^(\+?91)?[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' }) mobile: string;
  @ApiPropertyOptional() @IsOptional() @Transform(clean) @IsEmail() @MaxLength(160) email?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(clean) @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid PIN code' }) pincode?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dateOfBirth?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ type: AddressDto }) @IsOptional() @ValidateNested() @Type(() => AddressDto) address?: AddressDto;
}

export class UpdateCustomerDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Transform(clean) @MinLength(2) @MaxLength(160) @Matches(NAME, { message: 'Enter a valid name' }) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(clean) @IsEmail() @MaxLength(160) email?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(clean) @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid PIN code' }) pincode?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateString() dateOfBirth?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ type: AddressDto }) @IsOptional() @ValidateNested() @Type(() => AddressDto) address?: AddressDto;
}

export class UpdateMeDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Transform(clean) @MinLength(2) @MaxLength(160) @Matches(NAME, { message: 'Enter a valid name' }) fullName?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value)) @IsEmail() @MaxLength(160) email?: string | null;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value)) @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid PIN code' }) pincode?: string | null;
}

export class CustomerStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE', 'BLOCKED', 'DELETED'] }) @IsIn(['ACTIVE', 'INACTIVE', 'BLOCKED', 'DELETED']) status: CustomerStatus;
  @ApiProperty() @IsString() @MinLength(5) @MaxLength(500) reason: string;
}

export class CustomerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: CustomerStatus }) @IsOptional() @IsEnum(CustomerStatus) status?: CustomerStatus;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}

export class DeleteAccountDto {
  @ApiProperty() @Matches(/^\d{6}$/) otp: string;
  @ApiProperty({ description: 'Must be the word DELETE' }) @Equals('DELETE', { message: 'Type DELETE to confirm' }) confirmation: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class NotificationPreferencesDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() pushEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() paymentReminders?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() paymentUpdates?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() schemeUpdates?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() maturityReminders?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() offers?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() announcements?: boolean;
  @ApiPropertyOptional({ description: 'Daily gold rate notice (opt-in)' }) @IsOptional() @IsBoolean() goldRateUpdates?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() smsEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() emailEnabled?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() whatsappEnabled?: boolean;
}
