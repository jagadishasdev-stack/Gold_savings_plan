import { Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor, CustomerOnly } from '../../common/decorators/auth.decorators';
import { Actor, CustomerActor, isStaff } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { PaymentsService } from '../payments/payments.service';
import { InstallmentQueryDto } from './installment.dto';
import { InstallmentsService } from './installments.service';

@ApiTags('Installments')
@ApiBearerAuth()
@Controller('installments')
export class InstallmentsController {
  constructor(private readonly installments: InstallmentsService, private readonly payments: PaymentsService) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.INSTALLMENTS_READ)) throw AppException.forbidden();
  }

  @Get()
  @ApiOperation({ summary: 'List installments (status: PAID | PENDING | OVERDUE | UPCOMING)' })
  list(@CurrentActor() actor: Actor, @Query() q: InstallmentQueryDto) {
    this.assertRead(actor);
    return this.installments.list(actor, q);
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.installments.get(actor, id);
  }

  @Post(':id/pay')
  @CustomerOnly()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Start an online payment for this installment (same as POST /payments/create)' })
  pay(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Headers('idempotency-key') key?: string) {
    return this.payments.createForInstallment(actor, id, key);
  }
}
