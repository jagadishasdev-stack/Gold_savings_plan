import axios, { AxiosInstance } from 'axios';
import { CheckoutParams, GatewayOrder, GatewayPayment, GatewayRefund, mapMethod, PaymentGatewayService, WebhookEvent } from './payment-gateway';
import { header, hmacSha256Hex, safeEqualHex } from './hmac';

/** Razorpay Orders API + Checkout + Webhooks. */
export class RazorpayGateway implements PaymentGatewayService {
  readonly provider = 'razorpay';
  private readonly http: AxiosInstance;

  constructor(private readonly keyId: string, private readonly keySecret: string, private readonly webhookSecret: string) {
    this.http = axios.create({
      baseURL: 'https://api.razorpay.com/v1',
      auth: { username: keyId, password: keySecret },
      timeout: 15_000,
    });
  }

  async createOrder(input: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder> {
    const { data } = await this.http.post('/orders', {
      amount: input.amountPaise,
      currency: input.currency,
      receipt: input.receipt.slice(0, 40),
      notes: input.notes,
      payment_capture: 1,
    });
    return { providerOrderId: data.id, amountPaise: data.amount, currency: data.currency, raw: data };
  }

  checkoutParams(order: { providerOrderId: string; amountPaise: number; currency: string }): CheckoutParams {
    return { provider: this.provider, keyId: this.keyId, orderId: order.providerOrderId, amountPaise: order.amountPaise, currency: order.currency };
  }

  verifyCheckoutSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean {
    const expected = hmacSha256Hex(this.keySecret, `${input.providerOrderId}|${input.providerPaymentId}`);
    return safeEqualHex(expected, input.signature);
  }

  private toPayment(p: any): GatewayPayment {
    const status = p.status === 'captured' ? 'captured' : p.status === 'failed' ? 'failed' : p.status === 'authorized' ? 'authorized' : 'pending';
    return {
      providerPaymentId: p.id,
      providerOrderId: p.order_id,
      status,
      amountPaise: p.amount,
      currency: p.currency,
      method: mapMethod(p.method),
      errorCode: p.error_code ?? undefined,
      errorDescription: p.error_description ?? undefined,
      raw: p,
    };
  }

  async fetchPayment(providerPaymentId: string): Promise<GatewayPayment> {
    const { data } = await this.http.get(`/payments/${encodeURIComponent(providerPaymentId)}`);
    return this.toPayment(data);
  }

  async fetchOrderPayments(providerOrderId: string): Promise<GatewayPayment[]> {
    const { data } = await this.http.get(`/orders/${encodeURIComponent(providerOrderId)}/payments`);
    return (data.items ?? []).map((p: any) => this.toPayment(p));
  }

  async refund(input: { providerPaymentId: string; amountPaise: number; notes: Record<string, string> }): Promise<GatewayRefund> {
    const { data } = await this.http.post(`/payments/${encodeURIComponent(input.providerPaymentId)}/refund`, {
      amount: input.amountPaise,
      notes: input.notes,
      speed: 'normal',
    });
    return {
      providerRefundId: data.id,
      providerPaymentId: data.payment_id,
      amountPaise: data.amount,
      status: data.status === 'processed' ? 'processed' : data.status === 'failed' ? 'failed' : 'pending',
      raw: data,
    };
  }

  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): boolean {
    const signature = header(headers, 'x-razorpay-signature');
    if (!signature) return false;
    return safeEqualHex(hmacSha256Hex(this.webhookSecret, rawBody), signature);
  }

  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent {
    const body = JSON.parse(rawBody.toString('utf8'));
    const eventType: string = body.event;
    const eventId = header(headers, 'x-razorpay-event-id') ?? `${eventType}:${body.payload?.payment?.entity?.id ?? body.payload?.refund?.entity?.id}:${body.created_at}`;
    if (eventType === 'payment.captured' || eventType === 'payment.failed') {
      return { kind: eventType, eventId, eventType, payment: this.toPayment(body.payload.payment.entity) };
    }
    if (eventType === 'refund.processed' || eventType === 'refund.failed') {
      const r = body.payload.refund.entity;
      return {
        kind: eventType,
        eventId,
        eventType,
        refund: { providerRefundId: r.id, providerPaymentId: r.payment_id, amountPaise: r.amount, status: eventType === 'refund.processed' ? 'processed' : 'failed', raw: r },
      };
    }
    return { kind: 'ignored', eventId, eventType };
  }
}
