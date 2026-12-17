import { FamilyRefundsService } from '../family/family-refunds.service';
import { FamilyModule } from '../family/family.module';
import { FamilyPaymentsService } from '../family/family-payments.service';
import { FamilyPaymentsController, FamilyRefundsController } from '../family/family-payments.controller';
import { OrderPaymentsService } from './order-payments.service';
import { OrderPaymentsController } from './order-payments.controller';
import { Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { LedgerModule } from '../ledger/ledger.module';
import { PAYMENT_GATEWAY } from './gateways/payment-gateway';
import { RazorpayGateway } from './gateways/razorpay.gateway';
import { SandboxGateway } from './gateways/sandbox.gateway';
import { PaymentSettlementService } from './payment-settlement.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { ReceiptPdfService } from './receipt-pdf.service';
import { WebhookService } from './webhook.service';

@Module({
  imports: [LedgerModule, FamilyModule],
  controllers: [FamilyRefundsController, FamilyPaymentsController, PaymentsController, OrderPaymentsController],
  providers: [
    FamilyRefundsService,
    FamilyPaymentsService,
    PaymentsService,
    OrderPaymentsService,
    PaymentSettlementService,
    WebhookService,
    ReceiptPdfService,
    {
      provide: PAYMENT_GATEWAY,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.payments.provider === 'razorpay'
          ? new RazorpayGateway(config.payments.key!, config.payments.secret!, config.payments.webhookSecret)
          : new SandboxGateway(config.payments.webhookSecret),
    },
  ],
  exports: [PaymentsService, PaymentSettlementService, ReceiptPdfService, PAYMENT_GATEWAY],
})
export class PaymentsModule {}
