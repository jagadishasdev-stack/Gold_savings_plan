import { router } from 'expo-router';
import { Text } from 'react-native';
import { useData, useSession } from '../../lib/queries';
import { Button, Card, ErrorText, Loading, Screen, styles, money } from '../../components/ui';
const items = [['schemes','Explore schemes'],['savings','My savings'],['shop','Shop jewellery'],['orders','My orders'],['redemptions','Redemptions'],['transactions','Transactions'],['ledger','Savings ledger'],['gold','Gold rates'],['offers','Offers'],['notifications','Notifications']] as const;
export default function CustomerHome() {
  const s=useSession(); const q=useData('/me/dashboard',s?.realm==='CUSTOMER'); const config=useData('/app-config',s?.realm==='CUSTOMER');
  if(s?.realm!=='CUSTOMER') return null;
  const features=config.data?.features??{};
  return <Screen title={`Hello, ${s.profile.fullName?.split(' ')[0]??'there'}`}>
    {q.isPending?<Loading/>:<ErrorText error={q.error}/>}
    <Card><Text style={styles.label}>Your savings</Text><Text style={styles.title}>{money(q.data?.savings?.combined??q.data?.totals?.totalSaved??0)}</Text>
      {q.data?.savings?.family!=null&&q.data.savings.familyGroups?.length>0?<Text style={styles.text}>Individual {money(q.data.savings.individual)} · Family {money(q.data.savings.family)}</Text>:<Text style={styles.text}>Build your future, one installment at a time.</Text>}</Card>
    {features.familySavings!==false&&<Button title="Family Gold" onPress={()=>router.push('/customer/family')}/>}
    {items.filter(([k])=>features[k==='gold'?'goldRates':k==='redemptions'?'redemption':k==='ledger'?'savings':k]!==false).map(([key,title])=><Button key={key} title={title} secondary onPress={()=>router.push({pathname:'/customer/list',params:{kind:key}})}/>)}
    {features.shop!==false&&<><Button title="Cart" onPress={()=>router.push('/customer/cart')}/><Button title="Wishlist" secondary onPress={()=>router.push('/customer/wishlist')}/></>}<Button title="Profile & preferences" secondary onPress={()=>router.push('/customer/profile')}/>
  </Screen>;
}
