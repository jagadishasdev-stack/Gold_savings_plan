import { Text } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useAction } from '../../lib/queries';
import { Button,ErrorText,Screen } from '../../components/ui';
export default function Support(){const {id}=useLocalSearchParams<{id:string}>();const update=useAction(`/support-requests/${id}`,'PATCH');return <Screen title="Support request"><ErrorText error={update.error}/>{['OPEN','IN_PROGRESS','RESOLVED','CLOSED'].map(status=><Button key={status} title={status.replace(/_/g,' ')} disabled={update.isPending} onPress={()=>update.mutate({status})}/>)}{update.isSuccess&&<Text>Status updated and recorded in Admin activity.</Text>}</Screen>}
