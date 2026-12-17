import { useState } from 'react';
import { Text } from 'react-native';
import { useAction } from '../../lib/queries';
import { Button,ErrorText,Field,Screen } from '../../components/ui';
export default function Support(){const [subject,setSubject]=useState('');const [message,setMessage]=useState('');const send=useAction('/support-requests');return <Screen title="Contact support"><Field label="Subject" value={subject} onChangeText={setSubject} maxLength={200}/><Field label="Message" value={message} onChangeText={setMessage} maxLength={2000} multiline/><ErrorText error={send.error}/><Button title="Send request" disabled={send.isPending||subject.trim().length<3||message.trim().length<10} onPress={()=>send.mutate({category:'GENERAL',subject,message})}/>{send.isSuccess&&<Text>Your request has been received.</Text>}</Screen>}
