import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { RedemptionsModule } from '../redemptions/redemptions.module';
import { JobsService } from './jobs.service';

@Module({ imports: [PaymentsModule, RedemptionsModule], providers: [JobsService] })
export class JobsModule {}
