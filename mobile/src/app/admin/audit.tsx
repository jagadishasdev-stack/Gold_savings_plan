import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { useData } from '../../lib/queries';
import { Card,ErrorText,Loading,Screen,styles,date } from '../../components/ui';
export default function Audit(){const {id}=useLocalSearchParams<{id:string}>();const q=useData(`/audit-logs?entryId=${id}`);const a=q.data?.items?.find((r:any)=>r.id===id);return <Screen title="Change details">{q.isPending?<Loading/>:null}<ErrorText error={q.error}/>{a&&<><Card><Text style={styles.label}>{a.action}</Text><Text style={styles.text}>{a.actorName} · {a.actorId}</Text><Text style={styles.text}>{date(a.createdAt)}</Text><Text style={styles.text}>{a.entityType} · {a.entityId}</Text></Card>{[['Before',a.oldValue],['After',a.newValue]].map(([label,value])=><Card key={String(label)}><Text style={styles.label}>{String(label)}</Text><Text selectable style={styles.text}>{JSON.stringify(value,null,2)??'No value recorded'}</Text></Card>)}</>}</Screen>}
