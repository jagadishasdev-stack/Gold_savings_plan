import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useData, useAction } from '../../lib/queries';
import { pay } from '../../lib/payments';
import { Button, Card, ErrorText, Loading, Screen, styles, money, date } from '../../components/ui';
export default function Saving() {
  const {id}=useLocalSearchParams<{id:string}>();const q=useData(`/enrollments/${id}`);const quote=useData(`/redemptions/quote/${id}`); const redeem=useAction('/redemptions'); const qc=useQueryClient();const [error,setError]=useState<unknown>();const [busy,setBusy]=useState(false); const e=q.data;
  async function payment(i:string){setBusy(true);setError(undefined);try{await pay('installment',i);await qc.invalidateQueries();}catch(err){setError(err);}finally{setBusy(false);}}
  return <Screen title={e?.enrollmentNumber??'My savings'}>{q.isPending?<Loading/>:null}<ErrorText error={q.error||error||redeem.error}/>{e&&<><Card><Text style={styles.label}>{e.scheme?.name}</Text><Text style={styles.title}>{money(e.ledgerBalance)}</Text><Text style={styles.text}>{e.paidInstallments}/{e.installmentCount} paid · {e.status}</Text><Text style={styles.text}>Maturity: {date(e.maturityDate)}</Text></Card>{e.summary?.nextInstallment&&<Button title="Pay next installment" disabled={busy} onPress={()=>void payment(e.summary.nextInstallment.id)}/>} {(e.installments??[]).map((i:any)=><Card key={i.id}><Text style={styles.label}>Installment {i.sequence}: {money(i.amount)}</Text><Text style={styles.text}>{date(i.dueDate)} · {i.status}</Text></Card>)}{quote.data&&<Card><Text style={styles.label}>Redemption: {money(quote.data.eligibleAmount)}</Text>{quote.data.reasons?.map((r:string)=><Text key={r} style={styles.text}>{r}</Text>)}<Button title="Request redemption" disabled={!quote.data.canRedeem||redeem.isPending} onPress={()=>redeem.mutate({enrollmentId:id})}/>{redeem.isSuccess&&<Text>Request received. The showroom will review it.</Text>}</Card>}</>}</Screen>;
}
