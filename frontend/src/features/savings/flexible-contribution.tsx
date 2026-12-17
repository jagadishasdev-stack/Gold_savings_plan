import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { customerApi, request } from '@/api/client';
import { errorMessage } from '@/api/errors';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Enrollment } from '@/types/api';
import { formatMoney } from '@/utils/format';
export function FlexibleContribution({enrollment:e}:{enrollment:Enrollment}){
  const [amount,setAmount]=useState('');const [busy,setBusy]=useState(false);const [error,setError]=useState('');const key=useRef<string|null>(null);const navigate=useNavigate();const qc=useQueryClient();
  async function submit(event:React.FormEvent){event.preventDefault();setBusy(true);setError('');key.current??=crypto.randomUUID();try{const r=await request<{installmentId:string}>(customerApi,{method:'POST',url:`/enrollments/${e.id}/contributions`,data:{amount,idempotencyKey:key.current}});await qc.invalidateQueries({queryKey:['enrollments']});navigate(`/checkout/${r.installmentId}`);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}}
  return <section className="my-6 space-y-4 border border-line bg-surface p-6"><h2 className="font-display text-2xl">Save at your own pace</h2><p className="text-sm text-muted">Add {formatMoney(e.contributionRules?.minInstallmentAmount??0)}–{formatMoney(e.contributionRules?.maxInstallmentAmount??0)} whenever you choose. You can make several contributions on the same day.</p><form onSubmit={submit} className="flex flex-wrap gap-3"><Input required aria-label="Contribution amount" inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" placeholder="Amount in rupees" value={amount} onChange={event=>{setAmount(event.target.value);key.current=null;}}/><Button loading={busy}>Add contribution</Button></form>{error&&<p role="alert" className="text-danger">{error}</p>}</section>;
}
