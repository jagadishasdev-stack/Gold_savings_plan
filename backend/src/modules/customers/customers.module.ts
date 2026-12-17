import { Module } from '@nestjs/common';
import { ErpBridgeModule } from '../../common/integrations/erp-bridge.module';
import { AuthModule } from '../auth/auth.module';
import { EnrollmentsModule } from '../enrollments/enrollments.module';
import { GoldRatesModule } from '../gold-rates/gold-rates.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { MeController } from './me.controller';
import { MeService } from './me.service';

@Module({
  imports: [AuthModule, EnrollmentsModule, GoldRatesModule, ErpBridgeModule],
  controllers: [CustomersController, MeController],
  providers: [CustomersService, MeService],
})
export class CustomersModule {}
