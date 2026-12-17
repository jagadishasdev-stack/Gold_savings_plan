import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { CurrentActor, RequirePermissions } from '../../common/decorators/auth.decorators';
import { StaffActor } from '../../common/context/actor';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { PERMISSIONS } from '../../common/rbac';
import { ReconciliationService } from './reconciliation.service';

class ReconciliationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() onlyDiscrepancies?: boolean;
}

class ReconciliationSummaryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() branchId?: string;
}

@ApiTags('Admin dashboard & reports')
@ApiBearerAuth()
@Controller('admin/reconciliation')
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.LEDGER_READ, PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: 'Read-only comparison of payment, ledger, enrollment and family totals' })
  summary(@CurrentActor() actor: StaffActor, @Query() q: ReconciliationSummaryDto) {
    return this.reconciliation.summary(actor, q);
  }

  @Get('enrollments')
  @RequirePermissions(PERMISSIONS.LEDGER_READ, PERMISSIONS.PAYMENTS_READ)
  @ApiOperation({ summary: 'Per-enrollment reconciliation; discrepancies first. Never modifies records.' })
  enrollments(@CurrentActor() actor: StaffActor, @Query() q: ReconciliationQueryDto) {
    return this.reconciliation.enrollments(actor, q);
  }
}
