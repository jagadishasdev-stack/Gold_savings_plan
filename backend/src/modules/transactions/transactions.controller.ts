import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentActor } from '../../common/decorators/auth.decorators';
import { Actor, isStaff } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { TransactionQueryDto } from './transaction.dto';
import { TransactionsService } from './transactions.service';
import { RequireFeature } from '../app-config/feature.decorator';

@ApiTags('Transactions')
@ApiBearerAuth()
@RequireFeature('TRANSACTIONS')
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.TRANSACTIONS_READ)) throw AppException.forbidden();
  }

  @Get()
  @ApiOperation({ summary: 'Payments, refunds, adjustments, benefits and redemptions in one timeline' })
  list(@CurrentActor() actor: Actor, @Query() q: TransactionQueryDto) {
    this.assertRead(actor);
    return this.transactions.list(actor, q);
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.transactions.get(actor, id);
  }
}
