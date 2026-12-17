import { Module } from '@nestjs/common';
import { ErpBridgeModule } from '../../common/integrations/erp-bridge.module';
import { LedgerModule } from '../ledger/ledger.module';
import { MaturityService } from './maturity.service';
import { RedemptionsController } from './redemptions.controller';
import { RedemptionsService } from './redemptions.service';

@Module({ imports: [LedgerModule, ErpBridgeModule], controllers: [RedemptionsController], providers: [RedemptionsService, MaturityService], exports: [MaturityService] })
export class RedemptionsModule {}
