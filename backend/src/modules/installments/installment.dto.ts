import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export class InstallmentQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['PAID', 'PENDING', 'OVERDUE', 'UPCOMING'] })
  @IsOptional()
  @IsIn(['PAID', 'PENDING', 'OVERDUE', 'UPCOMING'])
  status?: 'PAID' | 'PENDING' | 'OVERDUE' | 'UPCOMING';
  @ApiPropertyOptional() @IsOptional() @IsUUID() enrollmentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() schemeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional({ description: 'Due date from (YYYY-MM-DD)' }) @IsOptional() @IsDateString() from?: string;
  @ApiPropertyOptional({ description: 'Due date to (YYYY-MM-DD)' }) @IsOptional() @IsDateString() to?: string;
}
