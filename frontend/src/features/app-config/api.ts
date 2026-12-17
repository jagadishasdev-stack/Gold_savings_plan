import { useQuery } from '@tanstack/react-query';
import { customerApi, publicApi, request } from '@/api/client';
import { APP_CONFIG } from '@/config/app.config';
import { useSession } from '@/store/session.store';
import type { CustomerAppConfig, FeatureKey } from '@/types/api';

export const APP_CONFIG_KEY = ['app-config', APP_CONFIG.STORE_ID] as const;

/**
 * The admin-controlled shape of the customer app: enabled features, navigation,
 * homepage sections and banners. Loaded with the customer's session once signed
 * in, so branch-level overrides apply. Refreshed in the background, so admin
 * changes reach the app without a new build.
 */
export function useAppConfig() {
  const signedIn = useSession((s) => s.customer.status === 'authenticated');
  return useQuery({
    queryKey: [...APP_CONFIG_KEY, signedIn ? 'customer' : 'guest'],
    queryFn: () => request<CustomerAppConfig>(signedIn ? customerApi : publicApi, { url: '/app-config' }),
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
}

/**
 * Whether a customer feature is available. While the config is loading we answer
 * `undefined` so callers can wait instead of flashing a "not available" state.
 */
export function useFeature(key: FeatureKey): boolean | undefined {
  const { data } = useAppConfig();
  if (!data) return undefined;
  return data.features[key] !== false;
}
