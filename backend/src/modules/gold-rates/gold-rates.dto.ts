import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsDateString, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { GoldPurity } from '@prisma/client';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

const RATE = /^\d{1,8}(\.\d{1,2})?$/;

export class RateItemDto {
  @ApiProperty({ enum: GoldPurity }) @IsEnum(GoldPurity) purity: GoldPurity;
  @ApiProperty({ example: '6850.00' }) @IsString() @Matches(RATE, { message: 'Enter a valid rate per gram' }) ratePerGram: string;
}

export class CreateGoldRatesDto {
  @ApiProperty({ type: [RateItemDto] }) @ValidateNested({ each: true }) @Type(() => RateItemDto) @ArrayMinSize(1) @ArrayMaxSize(3) rates: RateItemDto[];
  @ApiPropertyOptional({ description: 'Defaults to now' }) @IsOptional() @IsDateString() effectiveFrom?: string;
  @ApiProperty({ example: 'Board rate' }) @IsString() @MinLength(2) @MaxLength(120) source: string;
}

export class CorrectGoldRateDto {
  @ApiProperty({ example: '6855.00' }) @IsString() @Matches(RATE) ratePerGram: string;
  @ApiProperty({ description: 'Why the rate is being corrected' }) @IsString() @MinLength(5) @MaxLength(120) source: string;
}

export class GoldRateQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: GoldPurity }) @IsOptional() @IsEnum(GoldPurity) purity?: GoldPurity;
  @ApiPropertyOptional() @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() to?: string;
}
