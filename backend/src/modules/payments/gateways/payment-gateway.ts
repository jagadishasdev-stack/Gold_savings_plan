import { PaymentMethod } from '@prisma/client';

/** Gateway-neutral order returned to the payment service. */
export interface GatewayOrder {
  providerOrderId: string;
  amountPaise: number;
  currency: string;
  raw: unknown;
}

/** Normalised gateway payment state, obtained server-to-server or from a verified webhook. */
export interface GatewayPayment {
  providerPaymentId: string;
  providerOrderId: string;
  status: 'captured' | 'authorized' | 'failed' | 'pending';
  amountPaise: number;
  currency: string;
  method: PaymentMethod | null;
  errorCode?: string;
  errorDescription?: string;
  raw: unknown;
}

export interface GatewayRefund {
  providerRefundId: string;
  providerPaymentId: string;
  amountPaise: number;
  status: 'processed' | 'pending' | 'failed';
  raw: unknown;
}

export type WebhookEvent =
  | { kind: 'payment.captured' | 'payment.failed'; eventId: string; eventType: string; payment: GatewayPayment }
  | { kind: 'refund.processed' | 'refund.failed'; eventId: string; eventType: string; refund: GatewayRefund }
  | { kind: 'ignored'; eventId: string; eventType: string };

/** Client-side data the browser needs to open the checkout. Never contains secrets. */
export interface CheckoutParams {
  provider: string;
  keyId?: string;
  orderId: string;
  amountPaise: number;
  currency: string;
}

/**
 * Abstraction over any payment provider. Business logic depends only on this
 * interface; adding a provider means implementing it and registering it.
 */
export interface PaymentGatewayService {
  readonly provider: string;
  createOrder(input: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }): Promise<GatewayOrder>;
  checkoutParams(order: { providerOrderId: string; amountPaise: number; currency: string }): CheckoutParams;
  /** Verifies the signature a browser checkout returns after payment (if the provider has one). */
  verifyCheckoutSignature(input: { providerOrderId: string; providerPaymentId: string; signature: string }): boolean;
  fetchPayment(providerPaymentId: string): Promise<GatewayPayment>;
  fetchOrderPayments(providerOrderId: string): Promise<GatewayPayment[]>;
  refund(input: { providerPaymentId: string; amountPaise: number; notes: Record<string, string> }): Promise<GatewayRefund>;
  /** Verifies webhook authenticity using the raw request body. */
  verifyWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): boolean;
  parseWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): WebhookEvent;
}

export const PAYMENT_GATEWAY = Symbol('PAYMENT_GATEWAY');

export function mapMethod(method: string | undefined | null): PaymentMethod | null {
  switch ((method ?? '').toLowerCase()) {
    case 'upi':
      return 'UPI';
    case 'card':
      return 'CARD';
    case 'netbanking':
    case 'net_banking':
      return 'NET_BANKING';
    case 'wallet':
      return 'WALLET';
    case '':
      return null;
    default:
      return 'OTHER';
  }
}
