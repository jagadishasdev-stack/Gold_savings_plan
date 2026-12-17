import { randomBytes } from 'node:crypto';
import { PaymentMethod } from '@prisma/client';
import { CheckoutParams, GatewayOrder, GatewayPayment, GatewayRefund, PaymentGatewayService, WebhookEvent } from './payment-gateway';
import { header, hmacSha256Hex, safeEqualHex } from './hmac';

const id = (prefix: string) => `${prefix}_sbx_${randomBytes(9).toString('base64url')}`;

/**
 * Development/test gateway. It behaves like a real provider: orders are created
 * here, the customer "pays" on a sandbox checkout, and the result reaches the
 * backend ONLY as an HMAC-signed webhook that goes through the same verification
 * and settlement path as production. It is refused at startup in production.
 */
export class SandboxGateway implements PaymentGatewayService {
  readonly provider = 'sandbox';
  private readonly orders = new Map<string, { amountPaise: number; currency: string }>();
  private readonly payments = new Map<string, GatewayPayment>();

  constructor(private readonly webhookSecret: string) {}

  async createOrder(input: { amountPaise: number; currency: string }): Promise<GatewayOrder> {
    const providerOrderId = id('order');
    this.orders.set(providerOrderId, { amountPaise: input.amountPaise, currency: input.currency });
    return { providerOrderId, amountPaise: input.amountPaise, currency: input.currency, raw: { id: providerOrderId, ...input } };
  }

  checkoutParams(order: { providerOrderId: string; amountPaise: number; currency: string }): CheckoutParams {
    return { provider: this.provider, orderId: order.providerOrderId, amountPaise: order.amountPaise, currency: order.currency };
  }

  verifyCheckoutSignature(): boolean {
    // The sandbox confirms payments exclusively through signed webhooks.
    return false;
  }

  async fetchPayment(providerPaymentId: string): Promise<GatewayPayment> {
    const p = this.payments.get(providerPaymentId);
    if (!p) throw new Error('Sandbox payment not found');
    return p;
  }

  async fetchOrderPayments(providerOrderId: string): Promise<GatewayPayment[]> {
    return [...this.payments.values()].filter((p) => p.providerOrderId === providerOrderId);
  }

  async refund(input: { providerPaymentId: string; amountPaise: number }): Promise<GatewayRefund> {
    const refundId = id('rfnd');
    return { providerRefundId: refundId, providerPaymentId: input.providerPaymentId, amountPaise: input.amountPaise, status: 'processed', raw: { id: refundId, ...input } };
  }

  /**
   * Simulates the customer completing checkout and returns a signed webhook
   * (body + headers) exactly as a real gateway would deliver it.
   */
  simulate(input: { providerOrderId: string; outcome: 'success' | 'failure'; method: PaymentMethod; amountPaise: number; currency: string }) {
    const payment: GatewayPayment = {
      providerPaymentId: id('pay'),
      providerOrderId: input.providerOrderId,
      status: input.outcome === 'success' ? 'captured' : 'failed',
      amountPaise: input.amountPaise,
      currency: input.currency,
      method: input.method,
      ...(input.outcome === 'failure' && { errorCode: 'BAD_REQUEST_ERROR', errorDescription: 'Payment was declined by the bank (sandbox)' }),
      raw: {},
    };
    this.payments.set(payment.providerPaymentId, payment);
    const body = Buffer.from(
      JSON.stringify({
        event: input.outcome === 'success' ? 'payment.captured' : 'payment.failed',
        created_at: Math.floor(Date.now() / 1000),
        payload: { payment: { ...payment, raw: undefined } },
      }),
    );
    const headers = { 'x-sandbox-signature': hmacSha256Hex(this.webhookSecret, body), 'x-sandbox-event-id': id('evt') };
    return { body, headers };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): boolean {
    const signature = header(headers, 'x-sandbox-signature');
    return !!signature && safeEqualHex(hmacSha256Hex(this.webhookSecret, rawBody), signature);
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent {
    const body = JSON.parse(rawBody.toString('utf8'));
    const eventId = header(headers, 'x-sandbox-event-id') ?? id('evt');
    const eventType: string = body.event;
    if (eventType === 'payment.captured' || eventType === 'payment.failed') {
      return { kind: eventType, eventId, eventType, payment: { ...body.payload.payment, raw: body.payload.payment } };
    }
    return { kind: 'ignored', eventId, eventType };
  }
}
