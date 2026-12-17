import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { api } from '../../lib/api';
import { useAction, useData } from '../../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, styles, money } from '../../components/ui';

/** Family Gold: the customer's family groups, invitations waiting for them, and joining with an invitation code. */
export default function FamilyList() {
  const params = useLocalSearchParams<{ token?: string }>();
  const families = useData('/family?limit=20'); const pending = useData<any[]>('/family/invitations/pending');
  const join = useAction<any>('/family/invitation'); const [busy, setBusy] = useState(false);
  const [token, setToken] = useState(params.token ?? ''); const [preview, setPreview] = useState<any>(null); const [error, setError] = useState<unknown>();
  async function answer(id: string, action: 'ACCEPT' | 'REJECT') {
    setError(undefined); setBusy(true);
    try {
      const res = await api<{ groupId?: string }>(`/family/invitations/${id}/respond`, 'POST', { action });
      await Promise.all([pending.refetch(), families.refetch()]);
      if (action === 'ACCEPT' && res.groupId) router.push({ pathname: '/customer/family-detail', params: { id: res.groupId } });
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function submitCode(action: 'PREVIEW' | 'ACCEPT' | 'REJECT') {
    setError(undefined);
    try {
      const r = await join.mutateAsync({ token: token.trim(), action });
      if (action === 'PREVIEW') setPreview(r); else { setPreview(null); setToken(''); if (r.groupId) router.push({ pathname: '/customer/family-detail', params: { id: r.groupId } }); }
    } catch (e) { setError(e); }
  }
  return <Screen title="Family Gold">
    <Text style={styles.subtitle}>Save together as a family. Every member’s contribution is recorded in their name.</Text>
    <ErrorText error={error || families.error || pending.error} />
    {(pending.data ?? []).map((inv) => <Card key={inv.id}>
      <Text style={styles.label}>Invitation: {inv.group.name}</Text>
      <Text style={styles.text}>{inv.group.owner.fullName} invited you · {inv.group.plan.name}</Text>
      <Button title="Accept" disabled={busy} onPress={() => void answer(inv.id, 'ACCEPT')} /><Button title="Decline" secondary disabled={busy} onPress={() => void answer(inv.id, 'REJECT')} />
    </Card>)}
    {families.isPending ? <Loading /> : (families.data?.items ?? []).map((g: any) => <Card key={g.id}>
      <Text style={styles.text}>{g.code}</Text><Text style={styles.label}>{g.name}</Text>
      {g.balance !== undefined && <Text style={styles.title}>{money(g.balance)}</Text>}
      <Text style={styles.text}>{g.familyType === 'JOINT' ? 'Joint family' : 'Immediate family'} · {String(g.status).toLowerCase()}</Text>
      <Button title="Open family" secondary onPress={() => router.push({ pathname: '/customer/family-detail', params: { id: g.id } })} />
    </Card>)}
    {!families.isPending && !families.data?.items?.length && !pending.data?.length && <Text style={styles.text}>Start a Family Gold Savings Plan and save together.</Text>}
    <Button title="Start family savings" onPress={() => router.push('/customer/family-new')} />
    <Card>
      <Text style={styles.label}>Have an invitation code?</Text>
      <Field label="Invitation code" value={token} onChangeText={(v) => { setToken(v); setPreview(null); }} autoCapitalize="none" autoCorrect={false} />
      {preview ? <><Text style={styles.label}>{preview.name} · {preview.code}</Text><Text style={styles.text}>{preview.terms}</Text><Button title="Accept and join" disabled={join.isPending} onPress={() => void submitCode('ACCEPT')} /><Button title="Decline" secondary disabled={join.isPending} onPress={() => void submitCode('REJECT')} /></>
        : <Button title="View invitation" secondary disabled={token.trim().length !== 43 || join.isPending} onPress={() => void submitCode('PREVIEW')} />}
    </Card>
    <Button title="Family rewards" secondary onPress={() => router.push('/customer/family-rewards')} />
  </Screen>;
}
