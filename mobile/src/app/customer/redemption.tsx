import { useLocalSearchParams } from 'expo-router';
import { Redemption } from '../../components/redemption';
export default function Page() { const { id } = useLocalSearchParams<{ id: string }>(); return <Redemption id={id} />; }
