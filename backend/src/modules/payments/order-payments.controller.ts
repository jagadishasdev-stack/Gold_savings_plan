import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentActor, CustomerOnly, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { RequireFeature } from '../app-config/feature.decorator';
import { OrderPaymentsService } from './order-payments.service';
import { WebhookService } from './webhook.service';
import { PAYMENT_GATEWAY, PaymentGatewayService } from './gateways/payment-gateway';
import { SandboxGateway } from './gateways/sandbox.gateway';
import { RefundPaymentDto, SandboxSimulateDto, VerifyCheckoutDto } from './dto/payment.dto';
import { toPaise } from '../../common/utils/money';

@Controller()
export class OrderPaymentsController {
  constructor(private readonly payments: OrderPaymentsService, private readonly webhook: WebhookService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayService) {}

  @Post('shop/orders/:id/pay') @CustomerOnly() @RequireFeature('SHOP')
  start(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string) { return this.payments.start(actor, id); }

  @Get('shop/orders/:id/payment') @CustomerOnly() @RequireFeature('SHOP')
  status(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string) { return this.payments.status(actor, id); }

  @Post('shop/orders/:id/payment/verify') @HttpCode(200) @CustomerOnly() @RequireFeature('SHOP')
  verify(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifyCheckoutDto) { return this.payments.verify(actor, id, dto); }

  @Post('shop/orders/:id/payment/sandbox') @HttpCode(200) @CustomerOnly() @RequireFeature('SHOP')
  async sandbox(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SandboxSimulateDto) {
    if (!(this.gateway instanceof SandboxGateway)) throw AppException.notFound('Sandbox');
    const o = await this.payments.owned(actor, id);
    if (!o.checkout || o.paymentStatus !== 'PENDING') throw AppException.conflict('NO_CHECKOUT', 'Start an unpaid checkout first');
    const event = this.gateway.simulate({ providerOrderId: o.checkout.providerOrderId, amountPaise: toPaise(o.total), currency: o.currency, ...dto });
    await this.webhook.handle(event.body, event.headers);
    return this.payments.status(actor, id);
  }

  @Get('admin/orders/:id/online-payments') @RequirePermissions('orders.read')
  adminStatus(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string) { return this.payments.status(actor, id); }

  @Post('admin/orders/:id/online-payments/:captureId/refund') @RequirePermissions('orders.update', 'payments.refund')
  refund(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Param('captureId', ParseUUIDPipe) captureId: string, @Body() dto: RefundPaymentDto) { return this.payments.refund(actor, id, captureId, dto.reason); }
}
