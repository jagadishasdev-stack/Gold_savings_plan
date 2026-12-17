import { Text } from 'react-native';
import { useData } from '../../lib/queries';
import { Card, ErrorText, Loading, Screen, styles, date } from '../../components/ui';

export default function FamilyRewards() {
  const q = useData('/family/rewards?limit=50');
  return <Screen title="Family rewards">
    {q.isPending ? <Loading /> : <ErrorText error={q.error} />}
    {!q.isPending && !q.data?.items?.length && <Text style={styles.text}>Your family rewards will appear here when you earn them.</Text>}
    {(q.data?.items ?? []).map((r: any) => <Card key={r.id}><Text style={styles.label}>{r.giftSnapshot.name}</Text><Text style={styles.text}>{r.group.name} · {r.reason}</Text><Text style={styles.text}>{date(r.earnedAt)} · {String(r.status).toLowerCase()}</Text></Card>)}
  </Screen>;
}
