import { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { Image, Text, View } from 'react-native';
import { getSession, restore } from '../lib/api';
import { BRAND_NAME, Button, ErrorText, Loading, Screen, styles } from '../components/ui';
export default function Welcome() {
  const [loading, setLoading] = useState(true); const [error, setError] = useState<unknown>();
  async function resume() { setLoading(true); setError(undefined); try { if (!getSession()) await restore(); const s = getSession(); if (s) router.replace(s.realm === 'STAFF' ? '/admin' : '/customer'); } catch(e) { setError(e); } finally { setLoading(false); } }
  useEffect(() => { void resume(); }, []);
  return <Screen title="Your gold. Your future."><Image source={require('../../assets/brand-logo.png')} accessibilityLabel={BRAND_NAME} resizeMode="contain" style={{ width: 180, height: 196, alignSelf: 'center', marginTop: 8 }} /><View style={{ paddingTop: 24 }}><Text style={styles.subtitle}>Save for the jewellery you love. One app for customers and store teams.</Text>{loading ? <Loading /> : <><Button title="Customer login" onPress={() => router.push({ pathname: '/login', params: { realm: 'CUSTOMER' } })} /><Button title="Admin login" secondary onPress={() => router.push({ pathname: '/login', params: { realm: 'STAFF' } })} /><ErrorText error={error} />{error ? <Button title="Retry connection" secondary onPress={() => void resume()} /> : null}</>}</View></Screen>;
}
