import { Module } from '@nestjs/common';
import { EnrollmentsModule } from '../enrollments/enrollments.module';
import { PaymentsModule } from '../payments/payments.module';
import { InstallmentsController } from './installments.controller';
import { InstallmentsService } from './installments.service';

@Module({ imports: [EnrollmentsModule, PaymentsModule], controllers: [InstallmentsController], providers: [InstallmentsService] })
export class InstallmentsModule {}
