import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { setTenant } from '../../lib/api';
import { useData } from '../../lib/queries';
import { Button,Card,ErrorText,Loading,Screen,styles } from '../../components/ui';
export default function Stores(){const [page,setPage]=useState(1);const q=useData(`/tenants?page=${page}&limit=20`);const qc=useQueryClient();return <Screen title="Choose store">{q.isPending?<Loading/>:null}<ErrorText error={q.error}/>{q.data?.items.map((s:any)=><Card key={s.id}><Text style={styles.label}>{s.name}</Text><Button title="Open store" onPress={()=>{setTenant(s.id);qc.clear();router.replace('/admin');}}/></Card>)}{page>1&&<Button title="Previous" onPress={()=>setPage(page-1)}/>} {q.data?.meta?.totalPages>page&&<Button title="Next" onPress={()=>setPage(page+1)}/>}</Screen>}
