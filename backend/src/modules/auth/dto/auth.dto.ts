import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsOptional, IsString, Length, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthAudience } from '@prisma/client';
import { PASSWORD_MESSAGE, PASSWORD_RULE } from '../../../common/utils/password';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' && value.trim() === '' ? undefined : typeof value === 'string' ? value.trim() : value);

export class SendOtpDto {
  @ApiProperty({ example: '9876543210' })
  @IsString()
  @Transform(trim)
  @Matches(/^(\+?91[\s-]?)?0?[6-9]\d{9}$/, { message: 'Enter a valid 10-digit mobile number' })
  mobile: string;

  @ApiPropertyOptional({ enum: AuthAudience, default: AuthAudience.CUSTOMER })
  @IsOptional()
  @IsEnum(AuthAudience)
  audience: AuthAudience = AuthAudience.CUSTOMER;
}

export class VerifyOtpDto extends SendOtpDto {
  @ApiProperty({ example: '123456' })
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP must be 6 digits' })
  otp: string;
}

export class RegisterDto {
  @ApiProperty() @IsString() registrationToken: string;

  @ApiProperty({ example: 'Ananya Rao' })
  @IsString()
  @Transform(trim)
  @MinLength(2)
  @MaxLength(160)
  @Matches(/^[\p{L}\p{M} .'-]+$/u, { message: 'Name may only contain letters, spaces and . \' -' })
  fullName: string;

  @ApiPropertyOptional() @IsOptional() @Transform(emptyToUndefined) @IsEmail() @MaxLength(160) email?: string;

  @ApiPropertyOptional({ example: '560001' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @Matches(/^[1-9]\d{5}$/, { message: 'Enter a valid 6-digit PIN code' })
  pincode?: string;

  @ApiPropertyOptional({ description: 'Branch code the customer registered through' })
  @IsOptional()
  @IsString()
  @Length(1, 32)
  branchCode?: string;
}

export class RefreshDto {
  @ApiPropertyOptional({ enum: AuthAudience, default: AuthAudience.CUSTOMER })
  @IsOptional()
  @IsEnum(AuthAudience)
  audience: AuthAudience = AuthAudience.CUSTOMER;

  @ApiPropertyOptional({ description: 'Native clients may send the refresh token in the body instead of the cookie' })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}

export class PasswordLoginDto {
  @ApiProperty({ example: 'rajesh@premiumjewellers.example', description: 'Email address or username' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @MinLength(3)
  @MaxLength(160)
  identifier: string;

  @ApiProperty() @IsString() @MinLength(1) @MaxLength(128) password: string;

  @ApiPropertyOptional({ default: false, description: 'Keep the session for 30 days instead of until the browser closes' })
  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class ForgotPasswordDto {
  @ApiProperty() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail() @MaxLength(160) email: string;
}

export class ResetPasswordDto {
  @ApiProperty() @IsString() @Length(20, 200) token: string;
  @ApiProperty() @IsString() @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE }) password: string;
}

export class ChangePasswordDto {
  @ApiPropertyOptional({ description: 'Required when a password is already set' }) @IsOptional() @IsString() @MaxLength(128) currentPassword?: string;
  @ApiProperty() @IsString() @Matches(PASSWORD_RULE, { message: PASSWORD_MESSAGE }) newPassword: string;
}
