import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { api, getSession, getTenant, subscribe } from './api';
export function useSession() { return useSyncExternalStore(subscribe, getSession); }
export function useData<T = any>(path: string, enabled = true) {
  const s = useSession(); const tenant = useSyncExternalStore(subscribe, getTenant);
  return useQuery<T>({ queryKey: [s?.profile.id, tenant, path], queryFn: () => api<T>(path), enabled, retry: 1 });
}
export function useAction<T = any>(path: string, method = 'POST') {
  const q = useQueryClient();
  return useMutation({ mutationFn: (data?: unknown) => api<T>(path, method, data), onSuccess: () => q.invalidateQueries() });
}
