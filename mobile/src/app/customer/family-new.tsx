import { useState } from 'react';
import { router } from 'expo-router';
import { Pressable, Switch, Text, View } from 'react-native';
import { useAction, useData } from '../../lib/queries';
import { Button, Card, ErrorText, Field, Loading, Screen, colors, styles, money } from '../../components/ui';

const TYPES = [
  { value: 'JOINT', title: 'Joint family', text: 'Grandparents, parents, siblings and their families saving together.' },
  { value: 'IMMEDIATE', title: 'Immediate family', text: 'You, your spouse and your children, or the close family you live with.' },
];

function Choice({ selected, title, text, onPress }: { selected: boolean; title: string; text: string; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={[styles.card, { borderColor: selected ? colors.gold : colors.line, borderWidth: selected ? 2 : 1 }]}>
    <Text style={styles.label}>{title}</Text><Text style={styles.text}>{text}</Text>
  </Pressable>;
}

/** Start a family plan: type → name → plan and showroom → review and accept. */
export default function FamilyNew() {
  const plans = useData<any[]>('/family/plans'); const config = useData('/public/config'); const create = useAction<any>('/family');
  const [type, setType] = useState(''); const [name, setName] = useState(''); const [planId, setPlanId] = useState(''); const [branchId, setBranchId] = useState(''); const [accept, setAccept] = useState(false);
  const plan = plans.data?.find((p) => p.id === planId);
  const branches: any[] = (config.data?.branches ?? []).filter((b: any) => !plan?.branchIds?.length || plan.branchIds.includes(b.id));
  async function submit() {
    const g = await create.mutateAsync({ planId, branchId, name: name.trim(), familyType: type, acceptTerms: accept, planVersion: plan.updatedAt }).catch(() => null);
    if (g) router.replace({ pathname: '/customer/family-detail', params: { id: g.id } });
  }
  if (plans.isPending || config.isPending) return <Screen title="Start family savings"><Loading /></Screen>;
  return <Screen title="Start family savings">
    <ErrorText error={plans.error || config.error || create.error} />
    {!plans.data?.length ? <Text style={styles.text}>Your showroom has not published a family savings plan yet.</Text> : <>
      <Text style={styles.label}>1. Family type</Text>
      <Text style={styles.text}>Choose the family type that best describes your savings group. It is a display category, not a legal identity.</Text>
      {TYPES.map((t) => <Choice key={t.value} selected={type === t.value} title={t.title} text={t.text} onPress={() => setType(t.value)} />)}
      <Field label="2. Family name" value={name} onChangeText={setName} placeholder="e.g. Sharma Family Gold Savings" maxLength={160} />
      <Text style={styles.label}>3. Family plan</Text>
      {plans.data.map((p) => <Choice key={p.id} selected={planId === p.id} title={p.name} text={`${p.durationMonths} months · ${p.minMembers}–${p.maxMembers} members · ${money(p.minimumAmount)}–${money(p.maximumAmount)} per contribution`} onPress={() => { setPlanId(p.id); setBranchId(''); setAccept(false); }} />)}
      {plan && <>
        <Text style={styles.label}>Showroom</Text>
        {branches.map((b) => <Choice key={b.id} selected={branchId === b.id} title={b.name} text={b.city ?? ''} onPress={() => setBranchId(b.id)} />)}
        <Card>
          <Text style={styles.label}>4. Review</Text>
          <Text style={styles.text}>{plan.accountingMode === 'GOLD_WEIGHT_ACCUMULATION' ? `Gold is accumulated in ${plan.purity} at the rate quoted for each payment.` : 'Your family savings are held as money.'}</Text>
          <Text style={styles.text}>Redemption consent: {String(plan.redemptionMode).replace(/_/g, ' ').toLowerCase()}.</Text>
          <Text style={[styles.text, { marginTop: 8 }]}>{plan.terms}</Text>
          <View style={[styles.row, { marginTop: 12 }]}><Switch value={accept} onValueChange={setAccept} accessibilityLabel="Accept plan terms" /><Text style={styles.text}>I accept these plan terms.</Text></View>
        </Card>
      </>}
      <Button title="Create family" disabled={!type || name.trim().length < 3 || !plan || !branchId || !accept || create.isPending} onPress={() => void submit()} />
    </>}
  </Screen>;
}
