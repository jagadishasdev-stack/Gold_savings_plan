import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { api } from './api';
const tokenKey = 'gold-savings-push-token';
export async function enablePush() {
  if(!Device.isDevice) throw new Error('Push notifications require a physical device and a development or release build.');
  const projectId=Constants.expoConfig?.extra?.eas?.projectId??Constants.easConfig?.projectId;
  if(!projectId) throw new Error('The Expo project must be configured before push notifications can be enabled.');
  if(Platform.OS==='android') await Notifications.setNotificationChannelAsync('default',{name:'Store notifications',importance:Notifications.AndroidImportance.DEFAULT});
  const permission=await Notifications.requestPermissionsAsync();
  if(permission.status!=='granted') throw new Error('Notification permission was not granted.');
  const token=(await Notifications.getExpoPushTokenAsync({projectId})).data;
  await api('/notifications/devices','POST',{token});
  await SecureStore.setItemAsync(tokenKey, token);
  await api('/me/notification-preferences','PATCH',{pushEnabled:true});
}
export async function unregisterPush(){
  const token = await SecureStore.getItemAsync(tokenKey);
  if(token){
    await api('/notifications/devices','DELETE',{token});
    await SecureStore.deleteItemAsync(tokenKey);
  }
}
