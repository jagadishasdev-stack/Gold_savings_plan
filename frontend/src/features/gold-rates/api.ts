import { useQuery } from '@tanstack/react-query';
import { cleanParams, publicApi, request } from '@/api/client';
import type { CurrentGoldRates, GoldRate, Paginated } from '@/types/api';

export function useCurrentGoldRates() {
  return useQuery({ queryKey: ['gold-rates', 'current'], queryFn: () => request<CurrentGoldRates>(publicApi, { url: '/gold-rates/current' }), staleTime: 5 * 60_000 });
}

export function useGoldRateHistory(params: { purity?: string; from?: string; limit?: number }) {
  return useQuery({
    queryKey: ['gold-rates', 'history', params],
    queryFn: () => request<Paginated<GoldRate>>(publicApi, { url: '/gold-rates', params: cleanParams({ limit: 100, order: 'desc', ...params }) }),
  });
}
