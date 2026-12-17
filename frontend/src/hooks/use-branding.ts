import { useQuery } from '@tanstack/react-query';
import { publicApi } from '@/api/client';
import { APP_CONFIG } from '@/config/app.config';
import type { PublicConfig } from '@/types/api';

/**
 * Store branding: API config (tenant settings) overlaid on build-time APP_CONFIG.
 * Components use this instead of hard-coding the store name anywhere.
 */
export function usePublicConfig() {
  return useQuery({
    queryKey: ['public-config', APP_CONFIG.STORE_ID],
    queryFn: async () => (await publicApi.get('/public/config')).data.data as PublicConfig,
    staleTime: 10 * 60_000,
    retry: 1,
  });
}

export function useBranding() {
  const { data } = usePublicConfig();
  const store = data?.store;
  return {
    storeName: store?.name ?? APP_CONFIG.STORE_NAME,
    tagline: store?.tagline ?? null,
    logoUrl: store?.logoUrl ?? APP_CONFIG.LOGO_URL,
    logoLightUrl: (store ? store.logoLightUrl : APP_CONFIG.LOGO_LIGHT_URL) || null,
    primaryColor: store?.primaryColor ?? APP_CONFIG.PRIMARY_COLOR,
    themeId: store?.themeId ?? APP_CONFIG.THEME_ID,
    supportPhone: store?.supportPhone ?? APP_CONFIG.SUPPORT_PHONE,
    whatsappNumber: store?.whatsappNumber ?? APP_CONFIG.WHATSAPP_NUMBER,
    supportEmail: store?.supportEmail ?? null,
    websiteUrl: store?.websiteUrl ?? APP_CONFIG.WEBSITE_URL,
    address: store?.address ?? null,
    socialLinks: store?.socialLinks ?? {},
    branches: data?.branches ?? [],
    documents: data?.documents ?? [],
    paymentMethods: (data?.settings.payment_methods as string[] | undefined) ?? ['UPI', 'CARD', 'NET_BANKING'],
    paymentProvider: data?.payments.provider ?? 'sandbox',
    razorpayKey: data?.payments.keyId,
    loaded: !!data,
  };
}
