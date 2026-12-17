import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Share, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { payFamily } from '../../lib/payments';
import { useData } from '../../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, styles, money, date } from '../../components/ui';

const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || '').replace(/\/$/, '');
const inviteLink = (token: string) => (WEB_URL ? `${WEB_URL}/family/invitation?token=${encodeURIComponent(token)}` : `goldsavings://customer/family?token=${encodeURIComponent(token)}`);

/** Plan-derived quick amounts: multiples of the minimum, capped at the maximum. */
function presets(min: string, max: string) {
  const lo = Number(min), hi = Number(max);
  return lo > 0 && hi >= lo ? [...new Set([1, 2, 5, 10].map((x) => lo * x).filter((x) => x <= hi))] : [];
}

export default function FamilyDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useData(`/family/${id}`); const qc = useQueryClient();
  const [amount, setAmount] = useState(''); const [mobile, setMobile] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState<unknown>(); const [busy, setBusy] = useState(false);
  const key = useRef<string | null>(null);
  const g = q.data;
  async function run(fn: () => Promise<unknown>) { setBusy(true); setError(undefined); setMessage(''); try { await fn(); await qc.invalidateQueries(); } catch (e) { setError(e); } finally { setBusy(false); } }
  if (q.isPending) return <Screen title="Family"><Loading /></Screen>;
  if (!g) return <Screen title="Family"><ErrorText error={q.error} /></Screen>;
  const active = g.membership?.status === 'ACTIVE'; const owner = g.membership?.role === 'OWNER'; const inviter = owner || g.membership?.role === 'MANAGER';
  const open = active && g.status === 'ACTIVE' && new Date(g.maturityDate) > new Date();
  const rules = g.rulesSnapshot;
  const contribute = () => run(async () => {
    key.current ??= `mobile-${id}-${Date.now()}`;
    const status = await payFamily(id, amount, key.current);
    if (status === 'SUCCESS') { setMessage(`Payment verified · ${money(amount)} added to the family savings.`); setAmount(''); key.current = null; }
    else setMessage('Payment awaiting verification. Pull to refresh in a moment.');
  });
  const invite = () => run(async () => {
    const r = await api<{ token: string }>(`/family/${id}/invitations`, 'POST', mobile ? { mobile } : {});
    if (mobile) setMessage(`Invitation sent to ${mobile}. They can accept it in Family Gold after signing in.`);
    await Share.share({ message: `Join our Family Gold Savings Group "${g.name}". Invitation code: ${r.token}\n${inviteLink(r.token)}` });
    setMobile('');
  });
  return <Screen title={g.name}>
    <Text style={styles.text}>{g.code} · {g.familyType === 'JOINT' ? 'Joint family' : 'Immediate family'} · {String(g.status).toLowerCase()} · matures {date(g.maturityDate)}</Text>
    <ErrorText error={error || q.error} />{message ? <Text accessibilityRole="alert" style={[styles.label, { marginVertical: 10 }]}>{message}</Text> : null}
    {!active ? <Card><Text style={styles.text}>You have left this family. Your contribution history is preserved below.</Text></Card> : <Card>
      <Text style={styles.text}>Total family savings</Text><Text style={styles.title}>{money(g.balance)}</Text>
      {rules.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' && <Text style={styles.label}>{Number(g.goldBalance).toFixed(3)} g {rules.purity} gold</Text>}
      <Text style={styles.text}>{g.totals?._count ?? 0} contributions · {g.members.filter((m: any) => m.status === 'ACTIVE').length} active members</Text>
      {g.nextMilestone && <Text style={[styles.text, { marginTop: 8 }]}>Next milestone {money(g.totals?._sum.amount)} / {money(g.nextMilestone)}{g.nextMilestoneReward ? ` · Reward: ${g.nextMilestoneReward}` : ''}</Text>}
    </Card>}
    {open && <Card>
      <Text style={styles.label}>Contribute now</Text>
      <Text style={styles.text}>{money(rules.minimumAmount)}–{money(rules.maximumAmount)} per contribution, as often as you like.</Text>
      <View style={styles.row}>{presets(rules.minimumAmount, rules.maximumAmount).map((v) => <Button key={v} title={money(v)} secondary onPress={() => { setAmount(String(v)); key.current = null; }} />)}</View>
      <Field label="Amount (₹)" keyboardType="decimal-pad" value={amount} onChangeText={(v) => { setAmount(v); key.current = null; }} />
      <Button title={amount ? `Pay ${money(amount)}` : 'Pay now'} disabled={busy || !/^\d+(\.\d{1,2})?$/.test(amount)} onPress={() => void contribute()} />
    </Card>}
    {active && <Card>
      <Text style={styles.label}>Members</Text>
      {g.members.map((m: any) => <Text key={m.id} style={styles.text}>{m.customer.fullName} · {String(m.role).toLowerCase()} · {String(m.status).toLowerCase()}</Text>)}
      {inviter && g.status === 'ACTIVE' && <>
        <Field label="Invite by mobile (optional)" keyboardType="phone-pad" value={mobile} onChangeText={setMobile} maxLength={10} />
        <Button title="Create and share invitation" disabled={busy || (!!mobile && !/^[6-9]\d{9}$/.test(mobile))} onPress={() => void invite()} />
      </>}
      {!owner && g.membership && <Button title="Leave family" secondary disabled={busy} onPress={() => void run(() => api(`/family/${id}/members/${g.membership.id}/remove`, 'POST'))} />}
    </Card>}
    <Card>
      <Text style={styles.label}>Recent contributions</Text>
      {!g.contributions.length && <Text style={styles.text}>Your family’s first contribution starts your shared gold journey.</Text>}
      {g.contributions.slice(0, 10).map((c: any) => <Text key={c.id} style={styles.text}>{date(c.createdAt)} · {c.member?.customer.fullName ?? 'You'} · {money(c.amount)}{c.goldWeight ? ` · ${c.goldWeight} g` : ''}</Text>)}
    </Card>
    {g.rewards?.length > 0 && <Card>
      <Text style={styles.label}>Rewards</Text>
      {g.rewards.map((r: any) => <Text key={r.id} style={styles.text}>{r.giftSnapshot.name} · {r.reason} · {String(r.status).toLowerCase()}</Text>)}
    </Card>}
    <Card>
      <Text style={styles.label}>Redemption</Text>
      <Text style={styles.text}>Authorization: {String(rules.redemptionMode).replace(/_/g, ' ').toLowerCase()}.</Text>
      {g.redemptions.map((r: any) => <View key={r.id}>
        <Text style={styles.text}>{money(r.amount)} · {r.status} · {r.approvalCustomerIds.length} of {r.requiredApprovals} approvals</Text>
        {active && r.status === 'REQUESTED' && <Button title="Give my consent" secondary disabled={busy} onPress={() => void run(() => api(`/family/${id}/redemptions/${r.id}/consent`, 'POST'))} />}
      </View>)}
      {owner && active && new Date(g.maturityDate) <= new Date() && Number(g.balance) > 0 && !g.redemptions.some((r: any) => ['REQUESTED', 'APPROVED', 'COMPLETED'].includes(r.status)) &&
        <Button title="Request family redemption" disabled={busy} onPress={() => void run(() => api(`/family/${id}/redemptions`, 'POST'))} />}
    </Card>
    <Button title="Refresh" secondary onPress={() => void q.refetch()} />
  </Screen>;
}
