import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RawResponse, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { AdjustmentQueryDto, CreateAdjustmentDto, LedgerQueryDto, ReviewAdjustmentDto, StatementQueryDto } from './dto/ledger.dto';
import { LedgerQueryService } from './ledger-query.service';
import { RequireFeature } from '../app-config/feature.decorator';

@ApiTags('Ledger')
@ApiBearerAuth()
@RequireFeature('SAVINGS')
@Controller('ledger')
export class LedgerController {
  constructor(private readonly ledger: LedgerQueryService) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.LEDGER_READ)) throw AppException.forbidden();
  }

  @Get()
  @ApiOperation({ summary: 'Digital savings ledger (immutable entries with running balance)' })
  list(@CurrentActor() actor: Actor, @Query() q: LedgerQueryDto) {
    this.assertRead(actor);
    return this.ledger.list(actor, q);
  }

  @Get('statement')
  @RawResponse()
  @ApiOperation({ summary: 'Download a statement as PDF or CSV' })
  async statement(@CurrentActor() actor: Actor, @Query() q: StatementQueryDto) {
    this.assertRead(actor);
    const file = await this.ledger.statement(actor, q);
    return new StreamableFile(file.buffer, { type: file.type, disposition: `attachment; filename="${file.filename}"` });
  }

  @Get('adjustments')
  @RequirePermissions(PERMISSIONS.LEDGER_READ)
  listAdjustments(@CurrentActor() actor: StaffActor, @Query() q: AdjustmentQueryDto) {
    return this.ledger.listAdjustments(actor, q);
  }

  @Post('adjustments')
  @RequirePermissions(PERMISSIONS.ADJUSTMENTS_REQUEST)
  @ResponseMessage('Adjustment submitted for approval')
  requestAdjustment(@CurrentActor() actor: StaffActor, @Body() dto: CreateAdjustmentDto) {
    return this.ledger.requestAdjustment(actor, dto);
  }

  @Patch('adjustments/:id')
  @RequirePermissions(PERMISSIONS.ADJUSTMENTS_APPROVE)
  @ResponseMessage('Adjustment reviewed')
  reviewAdjustment(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewAdjustmentDto) {
    return this.ledger.reviewAdjustment(actor, id, dto.action, dto.notes);
  }
}
