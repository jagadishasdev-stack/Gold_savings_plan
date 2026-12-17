import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Switch, Text, View } from 'react-native';
import { useData, useAction } from '../../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, styles, money } from '../../components/ui';
export default function Scheme() {
  const {id}=useLocalSearchParams<{id:string}>(); const q=useData(`/schemes/${id}`); const join=useAction('/enrollments'); const [amount,setAmount]=useState(''); const [accept,setAccept]=useState(false);
  const s=q.data; const chosen=amount||String(s?.installmentAmount??s?.minInstallmentAmount??'');
  return <Screen title={s?.name??'Scheme'}>{q.isPending?<Loading/>:<ErrorText error={q.error}/>}<ErrorText error={join.error}/>{s&&<><Text style={styles.subtitle}>{s.description}</Text><Card><Text style={styles.label}>{s.installmentCount} installments · {s.frequency??'MONTHLY'}</Text><Text style={styles.text}>From {money(s.minInstallmentAmount)} per installment</Text></Card>{s.benefits?.map((b:any)=><Card key={b.id}><Text style={styles.label}>{b.title}</Text><Text style={styles.text}>{b.description}</Text></Card>)}<Field label="Installment amount (₹)" value={chosen} onChangeText={setAmount} keyboardType="decimal-pad"/>{s.terms?.map((t:any)=><Text key={t.id} style={[styles.text,{marginBottom:10}]}>{t.content}</Text>)}<View style={styles.row}><Switch value={accept} onValueChange={setAccept}/><Text>I accept these scheme terms</Text></View><Button title={join.isPending?'Joining…':'Join scheme'} disabled={!accept||join.isPending||!chosen} onPress={()=>join.mutate({schemeId:id,installmentAmount:chosen,acceptTerms:true,termsVersion:s.termsVersion},{onSuccess:r=>router.replace({pathname:'/customer/saving',params:{id:r.enrollment.id}})})}/></>}</Screen>;
}
