import { FamilyRefundsService } from './family-refunds.service';
import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentActor, CustomerOnly, RequirePermissions } from '../../common/decorators/auth.decorators';
import { CustomerActor, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { toPaise } from '../../common/utils/money';
import { RequireFeature } from '../app-config/feature.decorator';
import { PAYMENT_GATEWAY, PaymentGatewayService } from '../payments/gateways/payment-gateway';
import { SandboxGateway } from '../payments/gateways/sandbox.gateway';
import { RefundPaymentDto, SandboxSimulateDto, VerifyCheckoutDto } from '../payments/dto/payment.dto';
import { WebhookService } from '../payments/webhook.service';
import { FamilyPaymentsService } from './family-payments.service';
import { FamilyPaymentDto } from './family.dto';
@ApiTags('Family payments')
@Controller('family/:id/payments') @CustomerOnly() @RequireFeature('FAMILY_SAVINGS')
export class FamilyPaymentsController {
  constructor(private readonly payments:FamilyPaymentsService,private readonly webhook:WebhookService,@Inject(PAYMENT_GATEWAY)private readonly gateway:PaymentGatewayService){}
  @Post() start(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Body() d:FamilyPaymentDto){return this.payments.start(a,id,d);}
  @Get(':paymentId') status(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('paymentId',ParseUUIDPipe) p:string){return this.payments.status(a,id,p);}
  @Post(':paymentId/verify') @HttpCode(200) verify(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('paymentId',ParseUUIDPipe) p:string,@Body() d:VerifyCheckoutDto){return this.payments.verify(a,id,p,d);}
  @Post(':paymentId/sandbox') @HttpCode(200) async sandbox(@CurrentActor() a:CustomerActor,@Param('id',ParseUUIDPipe) id:string,@Param('paymentId',ParseUUIDPipe) p:string,@Body() d:SandboxSimulateDto){
    if(!(this.gateway instanceof SandboxGateway))throw AppException.notFound('Sandbox');
    const payment=await this.payments.owned(a,id,p);if(payment.status!=='PENDING')throw AppException.conflict('PAYMENT_COMPLETE','Payment is already complete');
    const event=this.gateway.simulate({providerOrderId:payment.providerOrderId,amountPaise:toPaise(payment.amount),currency:payment.currency,...d});
    await this.webhook.handle(event.body,event.headers);return this.payments.status(a,id,p);
  }
}

@Controller('admin/family/:id/captures')
export class FamilyRefundsController {
  constructor(private readonly refunds:FamilyRefundsService){}
  @Get() @RequirePermissions('family.read','payments.read') list(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string){return this.refunds.captures(a,id);}
  @Post(':captureId/refund') @RequirePermissions('family.read','payments.refund') refund(@CurrentActor() a:StaffActor,@Param('id',ParseUUIDPipe) id:string,@Param('captureId',ParseUUIDPipe) captureId:string,@Body() d:RefundPaymentDto){return this.refunds.request(a,id,captureId,d.reason);}
}
