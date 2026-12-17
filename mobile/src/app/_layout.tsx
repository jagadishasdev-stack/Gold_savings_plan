import { useEffect, useSyncExternalStore } from 'react';
import { AppState, View } from 'react-native';
import { Stack, router, useSegments } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { getSession, subscribe, logout } from '../lib/api';
import { BRAND_NAME, colors } from '../components/ui';
export const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15000 } } });
export default function Layout() {
  const s = useSyncExternalStore(subscribe, getSession);
  const segments = useSegments();
  useEffect(() => { if (segments[0] === 'customer' && s?.realm !== 'CUSTOMER' || segments[0] === 'admin' && s?.realm !== 'STAFF') router.replace('/'); }, [s, segments]);
  useEffect(() => {
    let backgroundAt = Date.now();
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') backgroundAt = Date.now();
      else if (s?.realm === 'STAFF' && Date.now() - backgroundAt > (s.profile.idleTimeoutMinutes ?? 30) * 60000) void logout().then(() => { queries.clear(); router.replace('/'); });
    });
    return () => listener.remove();
  }, [s]);
  return <QueryClientProvider client={queries}><View style={{ flex: 1, backgroundColor: colors.bg }}><StatusBar style="dark" /><Stack screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink, headerTitle: BRAND_NAME, contentStyle: { backgroundColor: colors.bg } }}><Stack.Screen name="index" options={{ headerShown: false }} /></Stack></View></QueryClientProvider>;
}
