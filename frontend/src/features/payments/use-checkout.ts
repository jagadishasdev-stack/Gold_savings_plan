import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { useBranding } from '@/hooks/use-branding';
import { useSession } from '@/store/session.store';
import type { Payment, PaymentMethod } from '@/types/api';
import { newIdempotencyKey } from '@/utils/idempotency';
import { useStartPayment, useVerifyCheckout } from './api';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Unable to load the payment gateway'));
    document.body.appendChild(s);
  });
}

const RZP_METHOD: Partial<Record<PaymentMethod, string>> = { UPI: 'upi', CARD: 'card', NET_BANKING: 'netbanking', WALLET: 'wallet' };

/**
 * Starts a payment for an installment and hands off to the configured gateway.
 * The browser never decides the outcome: success is shown only after the API
 * has verified the gateway result (signature + server fetch, or webhook).
 */
export function useCheckout() {
  const navigate = useNavigate();
  const start = useStartPayment();
  const verify = useVerifyCheckout();
  const { storeName, primaryColor } = useBranding();
  const profile = useSession((s) => s.customer.profile);
  // One idempotency key per installment attempt, so double-taps never create two payments.
  const attempt = useRef<{ installmentId: string; key: string } | null>(null);

  const statusUrl = (p: Payment, welcome?: boolean) => `/payments/${p.id}${welcome ? '?welcome=1' : ''}`;

  async function pay(installmentId: string, method: PaymentMethod, opts: { welcome?: boolean } = {}) {
    if (attempt.current?.installmentId !== installmentId) attempt.current = { installmentId, key: newIdempotencyKey() };
    let payment: Payment;
    try {
      payment = await start.mutateAsync({ installmentId, idempotencyKey: attempt.current.key });
    } catch (e) {
      toast.error(errorMessage(e));
      return;
    }
    // Fresh key for any later retry of this installment.
    attempt.current = null;

    if (!payment.checkout) {
      navigate(statusUrl(payment, opts.welcome));
      return;
    }
    if (payment.checkout.provider === 'sandbox') {
      navigate(`/pay/${payment.id}?method=${method}${opts.welcome ? '&welcome=1' : ''}`);
      return;
    }

    try {
      await loadRazorpay();
    } catch (e) {
      toast.error(errorMessage(e));
      navigate(statusUrl(payment, opts.welcome));
      return;
    }
    const rzp = new window.Razorpay!({
      key: payment.checkout.keyId,
      order_id: payment.checkout.orderId,
      amount: payment.checkout.amountPaise,
      currency: payment.checkout.currency,
      name: storeName,
      description: `${payment.enrollment.schemeName} · Installment ${payment.installment.sequence}`,
      prefill: { name: profile?.fullName, contact: profile?.mobile, email: profile?.email ?? undefined, method: RZP_METHOD[method] },
      theme: { color: primaryColor },
      handler: async (resp: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
        try {
          await verify.mutateAsync({ paymentId: payment.id, providerOrderId: resp.razorpay_order_id, providerPaymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature });
        } finally {
          // Even if verification fails here, the status page reconciles with the gateway.
          navigate(statusUrl(payment, opts.welcome));
        }
      },
      modal: { ondismiss: () => navigate(statusUrl(payment, opts.welcome)) },
    });
    rzp.open();
  }

  return { pay, isStarting: start.isPending || verify.isPending };
}
