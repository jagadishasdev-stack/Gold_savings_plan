import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { customerApi, request } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/utils/cn';
import { loadRazorpay } from '@/features/payments/use-checkout';
import { Family, inr } from './api';

interface Checkout {id:string;status:string;checkout:{provider:string;keyId?:string;orderId:string;amountPaise:number;currency:string}}

/** Suggested amounts come from the agreed plan: multiples of its minimum, capped at its maximum. */
export function quickAmounts(min:string,max:string){
  const lo=Number(min),hi=Number(max);
  if(!(lo>0)||!(hi>=lo))return [];
  return [...new Set([1,2,5,10].map(x=>lo*x).filter(x=>x<=hi))];
}

export function FamilyPayment({family}:{family:Family}){
  const [amount,setAmount]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [checkout,setCheckout]=useState<Checkout|null>(null);const [status,setStatus]=useState('');const [paid,setPaid]=useState('');const key=useRef<string|null>(null);const qc=useQueryClient();
  const rules=family.rulesSnapshot;const presets=quickAmounts(rules.minimumAmount,rules.maximumAmount);
  function choose(value:string){setAmount(value);key.current=null;setStatus('');setPaid('');}
  async function refresh(id:string){
    const result=await request<{status:string;amount:string}>(customerApi,{url:`/family/${family.id}/payments/${id}`});setStatus(result.status);
    await qc.invalidateQueries({queryKey:['family']});
    if(result.status==='SUCCESS'){setPaid(result.amount);setCheckout(null);key.current=null;setAmount('');}
  }
  async function pay(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');setPaid('');try{
    key.current??=crypto.randomUUID();const p=await request<Checkout>(customerApi,{method:'POST',url:`/family/${family.id}/payments`,data:{amount,idempotencyKey:key.current}});setCheckout(p);
    if(p.status==='SUCCESS'){await refresh(p.id);return;}if(p.checkout.provider==='sandbox')return;
    await loadRazorpay();const c=p.checkout;
    new window.Razorpay!({key:c.keyId,order_id:c.orderId,amount:c.amountPaise,currency:c.currency,name:family.name,handler:async(r:{razorpay_payment_id:string;razorpay_order_id:string;razorpay_signature:string})=>{
      try{await request(customerApi,{method:'POST',url:`/family/${family.id}/payments/${p.id}/verify`,data:{providerPaymentId:r.razorpay_payment_id,providerOrderId:r.razorpay_order_id,signature:r.razorpay_signature}});await refresh(p.id);}catch(e){setError(errorMessage(e));}
    },modal:{ondismiss:()=>{void refresh(p.id).catch(e=>setError(errorMessage(e)));}}}).open();
  }catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
  async function simulate(outcome:string){if(!checkout)return;setBusy(true);try{await request(customerApi,{method:'POST',url:`/family/${family.id}/payments/${checkout.id}/sandbox`,data:{outcome,method:'UPI'}});await refresh(checkout.id);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}

  return <section id="contribute" className="space-y-5 border border-line bg-surface p-6">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="eyebrow">Contribute now</p><h2 className="mt-1 font-display text-2xl">{family.name}</h2></div>
      <dl className="text-xs text-muted sm:text-right"><dt className="sr-only">Family group ID</dt><dd className="font-mono">{family.code}</dd>{family.schemeName&&<><dt className="sr-only">Scheme</dt><dd>{family.schemeName}</dd></>}</dl>
    </div>
    {paid?<div role="status" className="flex items-start gap-3 border border-success/30 bg-success-soft p-4 text-sm">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success"/>
      <div><p className="font-semibold">Payment verified · {inr(paid)}</p><p className="text-muted">Your contribution is recorded in your name and the family savings are updated.</p><Button variant="link" className="h-auto p-0" onClick={()=>setPaid('')}>Make another contribution</Button></div>
    </div>:<form onSubmit={pay} className="space-y-4">
      {presets.length>0&&<div role="group" aria-label="Suggested amounts" className="flex flex-wrap gap-2">{presets.map(v=>
        <button key={v} type="button" disabled={!!checkout} onClick={()=>choose(String(v))} className={cn('rounded-full border px-4 py-2 text-sm tabular transition-colors disabled:opacity-50',Number(amount)===v?'border-brand bg-brand-soft text-brand-ink':'border-line hover:border-brand')}>{inr(v)}</button>)}</div>}
      <label className="block"><span className="text-sm">Custom amount</span><Input className="mt-1" required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" placeholder={`${inr(rules.minimumAmount)} – ${inr(rules.maximumAmount)}`} disabled={!!checkout} value={amount} onChange={e=>choose(e.target.value)}/></label>
      <p className="text-xs text-muted">Contribute any amount between {inr(rules.minimumAmount)} and {inr(rules.maximumAmount)}, as often as you like. Every payment is verified with the gateway before it is credited.</p>
      <Button block size="lg" loading={busy} disabled={!!checkout||!amount}>Pay {amount?inr(amount):'now'}</Button>
    </form>}
    {checkout?.checkout.provider==='sandbox'&&<div className="space-y-3 border border-line p-3"><p className="text-sm">Development checkout — no money is charged.</p><div className="flex gap-2"><Button disabled={busy} onClick={()=>void simulate('success')}>Simulate success</Button><Button variant="outline" disabled={busy} onClick={()=>void simulate('failure')}>Simulate failure</Button></div></div>}
    {checkout&&<Button variant="outline" disabled={busy} onClick={()=>void refresh(checkout.id).catch(e=>setError(errorMessage(e)))}>Check payment status</Button>}
    {status&&status!=='SUCCESS'&&<p role="status" className="text-sm">{status==='FAILED'?'The payment did not go through. No contribution was recorded.':'Payment awaiting verification. You can safely check its status.'}</p>}
    {error&&<p role="alert" className="text-danger">{error}</p>}
  </section>;
}
