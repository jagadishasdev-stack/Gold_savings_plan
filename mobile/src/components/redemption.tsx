import { useState } from 'react';
import { Text, Alert } from 'react-native';
import { useData, useAction, useSession } from '../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, styles, money, date } from './ui';
const transitions = [
  { action: 'REVIEW', from: ['REQUESTED'], permission: 'redemptions.review' },
  { action: 'APPROVE', from: ['REQUESTED', 'UNDER_REVIEW'], permission: 'redemptions.approve' },
  { action: 'REJECT', from: ['REQUESTED', 'UNDER_REVIEW', 'APPROVED'], permission: 'redemptions.approve' },
  { action: 'COMPLETE', from: ['APPROVED'], permission: 'redemptions.approve' },
  { action: 'CANCEL', from: ['REQUESTED', 'UNDER_REVIEW'], permission: 'redemptions.approve' },
];
export function Redemption({ id }: { id: string }) {
  const q = useData(`/redemptions/${id}`);
  const action = useAction(`/redemptions/${id}`, 'PATCH');
  const session = useSession();
  const [notes, setNotes] = useState('');
  const [invoice, setInvoice] = useState('');
  const r = q.data;
  return <Screen title={r?.requestNumber ?? 'Redemption'}>
    {q.isPending && <Loading />}<ErrorText error={q.error || action.error} />
    {r && <><Card><Text style={styles.label}>{r.status.replace(/_/g, ' ')}</Text><Text style={styles.title}>{money(r.eligibleAmount)}</Text><Text style={styles.text}>{r.customer?.fullName} · {r.enrollment?.scheme?.name}</Text><Text style={styles.text}>{date(r.createdAt)}</Text>{r.reviewNotes && <Text style={styles.text}>{r.reviewNotes}</Text>}{r.invoiceReference && <Text style={styles.text}>Invoice: {r.invoiceReference}</Text>}</Card>
      <Field label="Notes / reason" value={notes} onChangeText={setNotes} maxLength={500} multiline />
      {session?.realm === 'STAFF' && <Field label="Jewellery invoice number (to complete)" value={invoice} onChangeText={setInvoice} maxLength={80} />}
      {transitions.filter(t => t.from.includes(r.status) && (session?.realm === 'CUSTOMER' ? t.action === 'CANCEL' : session?.profile.permissions?.includes(t.permission))).map(t => <Button key={t.action} title={t.action} secondary disabled={action.isPending || (t.action === 'REJECT' && !notes.trim()) || (t.action === 'COMPLETE' && !invoice.trim())} onPress={() => Alert.alert(`${t.action.toLowerCase()} redemption?`, `Request ${r.requestNumber} · ${money(r.eligibleAmount)}`, [{ text: 'Back', style: 'cancel' }, { text: 'Confirm', onPress: () => action.mutate({ action: t.action, notes: notes.trim() || undefined, invoiceReference: invoice.trim() || undefined }) }])} />)}
    </>}
  </Screen>;
}
