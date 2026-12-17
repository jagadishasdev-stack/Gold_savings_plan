/**
 * White-label configuration. Build-time values come from VITE_* variables so the
 * same codebase can be deployed for any jewellery client; runtime branding from
 * GET /public/config (tenant settings in the admin console) overrides these.
 * No secrets ever live here — this file ships to the browser.
 */
const env = import.meta.env;

export const APP_CONFIG = {
  API_URL: env.VITE_API_URL || '/api',
  STORE_ID: env.VITE_STORE_ID || 'premium-jewellers',
  BRANCH_ID: env.VITE_BRANCH_ID || '',
  THEME_ID: (env.VITE_THEME_ID || 'ivory') as ThemeId,
  STORE_NAME: env.VITE_STORE_NAME || 'Rajesh Jewellery Mart',
  LOGO_URL: env.VITE_LOGO_URL || '/brand/rajesh-mark.png',
  LOGO_LIGHT_URL: env.VITE_LOGO_LIGHT_URL || '/brand/rajesh-mark-light.png',
  PRIMARY_COLOR: env.VITE_PRIMARY_COLOR || '#8A0405',
  SECONDARY_COLOR: env.VITE_SECONDARY_COLOR || '#1C1917',
  SUPPORT_PHONE: env.VITE_SUPPORT_PHONE || '',
  WHATSAPP_NUMBER: env.VITE_WHATSAPP_NUMBER || '',
  WEBSITE_URL: env.VITE_WEBSITE_URL || '',
} as const;

export type ThemeId = 'ivory' | 'noir' | 'rose';
