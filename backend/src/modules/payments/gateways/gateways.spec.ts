import { createHmac } from 'node:crypto';
import { RazorpayGateway } from './razorpay.gateway';
import { SandboxGateway } from './sandbox.gateway';

describe('SandboxGateway', () => {
  const gw = new SandboxGateway('whsec');

  it('produces webhooks that verify with the shared secret', async () => {
    const order = await gw.createOrder({ amountPaise: 500000, currency: 'INR' });
    const { body, headers } = gw.simulate({ providerOrderId: order.providerOrderId, outcome: 'success', method: 'UPI', amountPaise: 500000, currency: 'INR' });
    expect(gw.verifyWebhook(body, headers)).toBe(true);
    const evt = gw.parseWebhook(body, headers);
    expect(evt.kind).toBe('payment.captured');
    if (evt.kind === 'payment.captured') expect(evt.payment.amountPaise).toBe(500000);
  });

  it('rejects tampered bodies and wrong secrets', async () => {
    const { body, headers } = gw.simulate({ providerOrderId: 'o', outcome: 'success', method: 'UPI', amountPaise: 100, currency: 'INR' });
    const tampered = Buffer.from(body.toString().replace('"amountPaise":100', '"amountPaise":1'));
    expect(gw.verifyWebhook(tampered, headers)).toBe(false);
    expect(new SandboxGateway('other').verifyWebhook(body, headers)).toBe(false);
    expect(gw.verifyWebhook(body, {})).toBe(false);
  });

  it('never accepts browser checkout signatures', () => {
    expect(gw.verifyCheckoutSignature()).toBe(false);
  });
});

describe('RazorpayGateway signatures', () => {
  const gw = new RazorpayGateway('rzp_test_key', 'key_secret', 'webhook_secret');

  it('verifies checkout signature = HMAC(order_id|payment_id, key_secret)', () => {
    const signature = createHmac('sha256', 'key_secret').update('order_1|pay_1').digest('hex');
    expect(gw.verifyCheckoutSignature({ providerOrderId: 'order_1', providerPaymentId: 'pay_1', signature })).toBe(true);
    expect(gw.verifyCheckoutSignature({ providerOrderId: 'order_1', providerPaymentId: 'pay_2', signature })).toBe(false);
    expect(gw.verifyCheckoutSignature({ providerOrderId: 'order_1', providerPaymentId: 'pay_1', signature: 'not-hex' })).toBe(false);
  });

  it('verifies webhook signature over the raw body and parses captured payments', () => {
    const body = Buffer.from(JSON.stringify({
      event: 'payment.captured', created_at: 1,
      payload: { payment: { entity: { id: 'pay_1', order_id: 'order_1', status: 'captured', amount: 500000, currency: 'INR', method: 'netbanking' } } },
    }));
    const sig = createHmac('sha256', 'webhook_secret').update(body).digest('hex');
    const headers = { 'x-razorpay-signature': sig, 'x-razorpay-event-id': 'evt_1' };
    expect(gw.verifyWebhook(body, headers)).toBe(true);
    const evt = gw.parseWebhook(body, headers);
    expect(evt).toMatchObject({ kind: 'payment.captured', eventId: 'evt_1', payment: { method: 'NET_BANKING', amountPaise: 500000 } });
    expect(gw.verifyWebhook(body, { 'x-razorpay-signature': sig.replace(/.$/, '0') })).toBe(false);
  });
});
