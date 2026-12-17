import RazorpayCheckout from 'react-native-razorpay';
import { Alert } from 'react-native';
import { api, getSession } from './api';
import { BRAND_NAME, colors } from '../components/ui';
export async function pay(kind: 'order' | 'installment', id: string) {
  const p = kind === 'order' ? await api(`/shop/orders/${id}/pay`, 'POST') : await api('/payments/create', 'POST', { installmentId: id, idempotencyKey: `mobile-${id}-${Date.now()}` });
  const c = kind === 'order' ? p : p.checkout;
  if (!c) return;
  const verifyPath = kind === 'order' ? `/shop/orders/${id}/payment/verify` : `/payments/${p.id}/verify`;
  if(c.provider==='sandbox') {
    await new Promise<void>((resolve,reject)=>Alert.alert('Development checkout','No real money will be charged.',[
      {text:'Cancel',style:'cancel',onPress:()=>resolve()},
      {text:'Simulate success',onPress:()=>{ void api(kind==='order'?`/shop/orders/${id}/payment/sandbox`:`/payments/${p.id}/sandbox`,'POST',{outcome:'success',method:'UPI'}).then(()=>resolve(),reject); }},
    ], {cancelable:false})); return;
  }
  const profile=getSession()?.profile;
  const r = await RazorpayCheckout.open({key:c.keyId,order_id:c.orderId,amount:c.amountPaise,currency:c.currency,name:BRAND_NAME,description:'Jewellery and savings',prefill:{contact:profile?.mobile,email:profile?.email??'',name:profile?.fullName??profile?.name??''},theme:{color:colors.gold}});
  await api(verifyPath,'POST',{providerPaymentId:r.razorpay_payment_id,providerOrderId:r.razorpay_order_id,signature:r.razorpay_signature});
}

/** Family contribution: the server verifies the gateway signature before anything is credited. Returns the final payment status. */
export async function payFamily(groupId: string, amount: string, idempotencyKey: string): Promise<string> {
  const p = await api(`/family/${groupId}/payments`, 'POST', { amount, idempotencyKey });
  const status = () => api<{ status: string }>(`/family/${groupId}/payments/${p.id}`).then((r) => r.status);
  if (p.status === 'SUCCESS') return 'SUCCESS';
  const c = p.checkout;
  if (c.provider === 'sandbox') {
    await new Promise<void>((resolve, reject) => Alert.alert('Development checkout', 'No real money will be charged.', [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve() },
      { text: 'Simulate success', onPress: () => { void api(`/family/${groupId}/payments/${p.id}/sandbox`, 'POST', { outcome: 'success', method: 'UPI' }).then(() => resolve(), reject); } },
    ], { cancelable: false }));
    return status();
  }
  const profile = getSession()?.profile;
  const r = await RazorpayCheckout.open({ key: c.keyId, order_id: c.orderId, amount: c.amountPaise, currency: c.currency, name: BRAND_NAME, description: 'Family Gold Savings contribution', prefill: { contact: profile?.mobile, email: profile?.email ?? '', name: profile?.fullName ?? profile?.name ?? '' }, theme: { color: colors.gold } });
  await api(`/family/${groupId}/payments/${p.id}/verify`, 'POST', { providerPaymentId: r.razorpay_payment_id, providerOrderId: r.razorpay_order_id, signature: r.razorpay_signature });
  return status();
}
