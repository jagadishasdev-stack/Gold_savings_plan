import { Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentActor, CustomerOnly, Public, RawResponse, RequirePermissions, ResponseMessage } from '../../common/decorators/auth.decorators';
import { Actor, CustomerActor, isStaff, StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PERMISSIONS } from '../../common/rbac';
import { CreatePaymentDto, PaymentQueryDto, RecordCounterPaymentDto, RefundPaymentDto, SandboxSimulateDto, VerifyCheckoutDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';
import { ReceiptPdfService } from './receipt-pdf.service';
import { WebhookService } from './webhook.service';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly webhooks: WebhookService,
    private readonly pdf: ReceiptPdfService,
  ) {}

  private assertRead(actor: Actor) {
    if (isStaff(actor) && !actor.permissions.includes(PERMISSIONS.PAYMENTS_READ)) throw AppException.forbidden();
  }

  @Post('create')
  @CustomerOnly()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Create a payment intent + gateway order for an installment' })
  create(@CurrentActor() actor: CustomerActor, @Body() dto: CreatePaymentDto, @Headers('idempotency-key') key?: string) {
    return this.payments.createForInstallment(actor, dto.installmentId, key ?? dto.idempotencyKey);
  }

  @Post('webhook')
  @Public()
  @RawResponse()
  @SkipThrottle()
  @HttpCode(200)
  @ApiOperation({ summary: 'Payment gateway webhook (signature verified, idempotent)' })
  async webhook(@Req() req: Request & { rawBody?: Buffer }) {
    const result = await this.webhooks.handle(req.rawBody, req.headers);
    return { received: true, ...result };
  }

  @Post('counter')
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD)
  @ApiHeader({ name: 'Idempotency-Key', required: false })
  @ApiOperation({ summary: 'Record a payment received at the showroom counter' })
  @ResponseMessage('Payment recorded')
  counter(@CurrentActor() actor: StaffActor, @Body() dto: RecordCounterPaymentDto, @Headers('idempotency-key') key?: string) {
    return this.payments.recordCounterPayment(actor, dto, key);
  }

  @Get()
  list(@CurrentActor() actor: Actor, @Query() q: PaymentQueryDto) {
    this.assertRead(actor);
    return this.payments.list(actor, q);
  }

  @Get(':id')
  get(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.payments.get(actor, id);
  }

  @Post(':id/verify')
  @CustomerOnly()
  @HttpCode(200)
  @ApiOperation({ summary: 'Checkout callback: verified by signature and a server-side gateway fetch' })
  verify(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifyCheckoutDto) {
    return this.payments.verifyCheckout(actor, id, dto);
  }

  @Post(':id/sandbox')
  @CustomerOnly()
  @HttpCode(200)
  @ApiOperation({ summary: 'DEVELOPMENT ONLY: complete a sandbox checkout (emits a signed webhook)' })
  sandbox(@CurrentActor() actor: CustomerActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SandboxSimulateDto) {
    return this.payments.simulateSandbox(actor, id, dto, (body, headers) => this.webhooks.handle(body, headers));
  }

  @Post(':id/refund')
  @RequirePermissions(PERMISSIONS.PAYMENTS_REFUND)
  @HttpCode(200)
  @ResponseMessage('Refund processed')
  refund(@CurrentActor() actor: StaffActor, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RefundPaymentDto) {
    return this.payments.refund(actor, id, dto.reason);
  }

  @Get(':id/receipt')
  receipt(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    return this.payments.receipt(actor, id);
  }

  @Get(':id/receipt.pdf')
  @RawResponse()
  async receiptPdf(@CurrentActor() actor: Actor, @Param('id', ParseUUIDPipe) id: string) {
    this.assertRead(actor);
    const r = await this.payments.receipt(actor, id);
    return new StreamableFile(await this.pdf.receipt(r), {
      type: 'application/pdf',
      disposition: `attachment; filename="receipt-${r.receiptNumber}.pdf"`,
    });
  }
}
