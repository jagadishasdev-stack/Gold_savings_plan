import { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { clearSession } from '../../lib/api';
import { useData,useAction } from '../../lib/queries';
import { Button,ErrorText,Field,Screen,styles } from '../../components/ui';
export default function DeleteAccount(){const q=useData('/me/deletion');const send=useAction('/me/deletion/otp');const remove=useAction('/me/deletion');const [otp,setOtp]=useState('');const qc=useQueryClient();return <Screen title="Delete account"><Text style={styles.subtitle}>{q.data?.message??'Review your active savings before requesting deletion.'}</Text><ErrorText error={q.error||send.error||remove.error}/><Button title="Send verification code" disabled={send.isPending} onPress={()=>send.mutate()}/>{send.data?.devOtp&&<Text>Development OTP: {send.data.devOtp}</Text>}<Field label="Verification code" keyboardType="number-pad" value={otp} onChangeText={setOtp} maxLength={6}/><Button title="Confirm deletion request" disabled={otp.length!==6||remove.isPending} onPress={()=>remove.mutate({otp,confirmation:'DELETE'},{onSuccess:()=>{void clearSession().then(()=>{qc.clear();router.replace('/');});}})}/></Screen>}
