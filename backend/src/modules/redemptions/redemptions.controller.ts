import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, isStaff } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { CreateErpSaleDto, CreateRedemptionDto, RedemptionQueryDto, UpdateRedemptionDto } from './redemption.dto';
import { RedemptionsService } from './redemptions.service';
import { RequireFeature } from '../app-config/feature.decorator';

@ApiTags('Redemptions')
@ApiBearerAuth()
@RequireFeature('REDEMPTION')
@Controller('redemptions')
export class RedemptionsController {
  constructor(private readonly redemptions: RedemptionsService) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.REDEMPTIONS_READ)) throw AppException.forbidden();
  }

  @Get('quote/:enrollmentId')
  @ApiOperation({ summary: 'Eligible redemption amount, benefit and conditions for an enrollment' })
  quote(@CurrentActor() actor: Actor, @Param('enrollmentId', ParseUUIDPipe) enrollmentId: string) {
    this.assertRead(actor);
    return this.redemptions.quote(actor, enrollmentId);
  }

  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: RedemptionQueryDto) {
    this.assertRead(actor);
    return this.redemptions.list(actor, q);
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.redemptions.get(actor, id);
  }

  @Post()
  @ResponseMessage('Redemption request submitted')
  create(@CurrentActor() actor: Actor, @Body() dto: CreateRedemptionDto) {
    return this.redemptions.create(actor, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'REVIEW | APPROVE | REJECT | COMPLETE (staff) · CANCEL (customer or staff)' })
  @ResponseMessage('Redemption updated')
  update(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateRedemptionDto) {
    return this.redemptions.update(actor, id, dto.action, dto.notes, dto.invoiceReference);
  }

  @Post(':id/create-erp-sale')
  @ApiOperation({ summary: 'Create the matching Jewellery ERP sale for an APPROVED redemption and return its invoice number' })
  @ResponseMessage('ERP sale created')
  createErpSale(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateErpSaleDto) {
    return this.redemptions.createErpSale(actor, id, dto);
  }
}
