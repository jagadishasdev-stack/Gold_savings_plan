import { router, useLocalSearchParams } from 'expo-router';
import { Image, Text, View } from 'react-native';
import { useState } from 'react';
import { useData, useAction } from '../../lib/queries';
import { imageUrl } from '../../lib/api';
import { Button, Card, ErrorText, Loading, Screen, styles, money, date } from '../../components/ui';
const configs: Record<string,{title:string;path:string;screen?:string}> = {
  redemptions:{title:'Redemptions',path:'/redemptions',screen:'/customer/redemption'},
  schemes:{title:'Savings schemes',path:'/schemes',screen:'/customer/scheme'}, savings:{title:'My savings',path:'/enrollments',screen:'/customer/saving'},
  shop:{title:'Shop jewellery',path:'/shop/products',screen:'/customer/product'},orders:{title:'My orders',path:'/shop/orders',screen:'/customer/order'},
  transactions:{title:'Transactions',path:'/transactions'},ledger:{title:'Savings ledger',path:'/ledger'},gold:{title:'Gold rates',path:'/gold-rates/current'},
  offers:{title:'Offers',path:'/offers'},notifications:{title:'Notifications',path:'/notifications'},
};
export default function List() {
  const {kind}=useLocalSearchParams<{kind:string}>(); const c=configs[kind]??configs.schemes; const [page,setPage]=useState(1);
  const readAll=useAction('/notifications/read-all','PATCH'); const q=useData(`${c.path}?page=${page}&limit=20`); const rows=q.data?.items??q.data?.rates??(Array.isArray(q.data)?q.data:[]);
  return <Screen title={c.title}>{q.isPending?<Loading/>:null}<ErrorText error={q.error||readAll.error}/>{kind==='notifications'&&<Button title="Mark all as read" secondary disabled={readAll.isPending} onPress={()=>readAll.mutate(undefined)}/>}{!q.isPending&&!q.isError&&rows.length===0?<Text style={styles.text}>Nothing here yet.</Text>:null}
    {rows.map((r:any,i:number)=><Card key={r.id??i}>{(r.images?.[0]?.url||r.imageUrl)&&<Image source={{uri:imageUrl(r.images?.[0]?.url??r.imageUrl)}} style={{width:'100%',height:170,borderRadius:10,marginBottom:12}}/>}<Text style={styles.label}>{r.name??r.title??r.orderNumber??r.enrollmentNumber??r.receiptNumber??r.purity??r.description??'Transaction'}</Text>
      {r.scheme?.name&&<Text style={styles.text}>{r.scheme.name}</Text>}{r.body&&<Text style={styles.text}>{r.body}</Text>}{r.status&&<Text style={styles.text}>{r.status.replace(/_/g,' ')}</Text>}
      {r.pricing?.finalPrice!==undefined||r.finalPrice!==undefined||r.amount!==undefined||r.total!==undefined||r.ledgerBalance!==undefined||r.ratePerGram!==undefined?<Text style={styles.label}>{money(r.pricing?.finalPrice??r.finalPrice??r.amount??r.total??r.ledgerBalance??r.ratePerGram)}</Text>:null}
      {r.createdAt&&<Text style={styles.text}>{date(r.createdAt)}</Text>}{c.screen&&<Button title="View details" secondary onPress={()=>router.push({pathname:c.screen as any,params:{id:r.id}})}/>}
    </Card>)}<View style={styles.row}>{page>1&&<Button title="Previous" secondary onPress={()=>setPage(page-1)}/>} {q.data?.meta?.totalPages>page&&<Button title="Next" secondary onPress={()=>setPage(page+1)}/>}</View><Button title="Refresh" secondary onPress={()=>void q.refetch()}/></Screen>;
}
