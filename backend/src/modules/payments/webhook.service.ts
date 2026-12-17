import { FamilyRefundsService } from '../family/family-refunds.service';
import { FamilyPaymentsService } from '../family/family-payments.service';
import { OrderPaymentsService } from './order-payments.service';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../../common/errors/app.exception';
import { PAYMENT_GATEWAY, PaymentGatewayService, WebhookEvent } from './gateways/payment-gateway';
import { PaymentSettlementService } from './payment-settlement.service';

/**
 * Receives gateway webhooks. Signature is verified against the raw body before
 * anything is stored or processed; each (provider, eventId) is processed once.
 */
@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrderPaymentsService,
    private readonly families: FamilyPaymentsService,
    private readonly familyRefunds: FamilyRefundsService,
    private readonly settlement: PaymentSettlementService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGatewayService,
  ) {}

  async handle(rawBody: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    if (!rawBody?.length) throw new AppException('WEBHOOK_INVALID', 'Empty webhook body', HttpStatus.BAD_REQUEST);
    if (!this.gateway.verifyWebhook(rawBody, headers)) {
      this.logger.warn('Rejected webhook with invalid signature');
      throw new AppException('WEBHOOK_SIGNATURE_INVALID', 'Invalid signature', HttpStatus.UNAUTHORIZED);
    }

    let event: WebhookEvent;
    try {
      event = this.gateway.parseWebhook(rawBody, headers);
    } catch {
      throw new AppException('WEBHOOK_INVALID', 'Malformed webhook payload', HttpStatus.BAD_REQUEST);
    }

    const provider = this.gateway.provider;
    let record = await this.prisma.paymentWebhook.findUnique({ where: { provider_eventId: { provider, eventId: event.eventId } } });
    if (record?.processedAt) return { status: 'duplicate' as const };
    if (!record) {
      try {
        record = await this.prisma.paymentWebhook.create({
          data: { provider, eventId: event.eventId, eventType: event.eventType, signatureValid: true, payload: JSON.parse(rawBody.toString('utf8')) as Prisma.InputJsonValue },
        });
      } catch (e) {
        // Concurrent delivery of the same event: the other request owns processing.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return { status: 'duplicate' as const };
        throw e;
      }
    }

    const actor = { type: 'webhook' as const, provider };
    try {
      let outcome: string = 'ignored';
      if (event.kind === 'payment.captured') outcome = (await this.families.capture(provider, event.payment, actor)) ?? (await this.orders.capture(provider, event.payment, actor)) ?? await this.settlement.applyCapture(provider, event.payment, actor);
      else if (event.kind === 'payment.failed') outcome = await this.settlement.applyFailure(provider, event.payment, actor);
      else if (event.kind === 'refund.processed' || event.kind === 'refund.failed') outcome = (await this.familyRefunds.apply(provider, event.refund, actor)) ?? (await this.orders.applyRefund(provider, event.refund, actor)) ?? await this.settlement.applyRefund(provider, event.refund, actor);
      await this.prisma.paymentWebhook.update({ where: { id: record.id }, data: { processedAt: new Date(), processingError: null } });
      return { status: outcome };
    } catch (err) {
      this.logger.error({ err, eventId: event.eventId }, 'Webhook processing failed');
      await this.prisma.paymentWebhook.update({ where: { id: record.id }, data: { processingError: String((err as Error).message).slice(0, 1000) } });
      // Non-2xx so the gateway retries; the next delivery re-runs idempotent processing.
      throw err;
    }
  }
}
