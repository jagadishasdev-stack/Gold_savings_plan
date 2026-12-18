/**
 * Centralised, validated runtime configuration. Secrets are only ever read on the
 * server; nothing in here is exposed to clients.
 */
export interface AppConfig {
  env: 'development' | 'test' | 'production';
  port: number;
  corsOrigins: string[];
  appPublicUrl: string;
  logLevel: string;
  businessTimeZone: string;
  cookieSameSite: 'lax' | 'strict' | 'none';
  jwt: { accessSecret: string; refreshSecret: string; accessTtl: string; refreshTtlDays: number };
  otp: {
    provider: 'console' | 'msg91';
    secret: string;
    ttlSeconds: number;
    maxAttempts: number;
    resendCooldownSeconds: number;
    maxSendsPerHour: number;
    devEcho: boolean;
    /** Development only: every OTP is this fixed code. Refused in production. */
    devFixedCode?: string;
    msg91AuthKey?: string;
    msg91TemplateId?: string;
  };
  payments: {
    provider: 'sandbox' | 'razorpay';
    key?: string;
    secret?: string;
    webhookSecret: string;
    orderTtlMinutes: number;
  };
  throttle: { ttlSeconds: number; limit: number; disabled: boolean };
  mail: { provider: 'console' | 'smtp'; host?: string; port: number; secure: boolean; user?: string; password?: string; from?: string };
}

const int = (v: string | undefined, fallback: number) => {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : fallback;
};

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

export function loadConfig(): AppConfig {
  const env = (process.env.NODE_ENV ?? 'development') as AppConfig['env'];
  const config: AppConfig = {
    mail: {
      provider: (process.env.MAIL_PROVIDER as 'console' | 'smtp') ?? 'console',
      host: process.env.SMTP_HOST, port: int(process.env.SMTP_PORT, 587), secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER, password: process.env.SMTP_PASSWORD, from: process.env.MAIL_FROM,
    },
    env,
    port: int(process.env.PORT, 4000),
    corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:5173')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    appPublicUrl: process.env.APP_PUBLIC_URL ?? 'http://localhost:5173',
    logLevel: process.env.LOG_LEVEL ?? 'info',
    businessTimeZone: process.env.TZ_BUSINESS ?? 'Asia/Kolkata',
    cookieSameSite: (process.env.COOKIE_SAMESITE as AppConfig['cookieSameSite']) ?? 'lax',
    jwt: {
      accessSecret: required('JWT_SECRET'),
      refreshSecret: required('JWT_REFRESH_SECRET'),
      accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
      refreshTtlDays: int(process.env.JWT_REFRESH_TTL_DAYS, 30),
    },
    otp: {
      provider: (process.env.OTP_PROVIDER as AppConfig['otp']['provider']) ?? 'console',
      secret: required('OTP_SECRET'),
      ttlSeconds: int(process.env.OTP_TTL_SECONDS, 300),
      maxAttempts: int(process.env.OTP_MAX_ATTEMPTS, 5),
      resendCooldownSeconds: int(process.env.OTP_RESEND_COOLDOWN_SECONDS, 30),
      maxSendsPerHour: int(process.env.OTP_MAX_SENDS_PER_HOUR, 5),
      devEcho: process.env.OTP_DEV_ECHO === 'true',
      devFixedCode: process.env.OTP_DEV_FIXED_CODE || undefined,
      msg91AuthKey: process.env.MSG91_AUTH_KEY || undefined,
      msg91TemplateId: process.env.MSG91_TEMPLATE_ID || undefined,
    },
    payments: {
      provider: (process.env.PAYMENT_PROVIDER as AppConfig['payments']['provider']) ?? 'sandbox',
      key: process.env.PAYMENT_GATEWAY_KEY || undefined,
      secret: process.env.PAYMENT_GATEWAY_SECRET || undefined,
      webhookSecret: required('PAYMENT_WEBHOOK_SECRET'),
      orderTtlMinutes: int(process.env.PAYMENT_ORDER_TTL_MINUTES, 30),
    },
    throttle: {
      ttlSeconds: int(process.env.THROTTLE_TTL_SECONDS, 60),
      limit: int(process.env.THROTTLE_LIMIT, 120),
      // Browser acceptance tests sign in many times from one IP. Development/test only.
      disabled: process.env.THROTTLE_DISABLED === 'true',
    },
  };

  if (env === 'production') {
    if (config.mail.provider !== 'smtp') throw new Error('MAIL_PROVIDER=smtp is required in production');
    const weak = [config.jwt.accessSecret, config.jwt.refreshSecret, config.otp.secret, config.payments.webhookSecret];
    if (weak.some((s) => s.length < 32 || s.startsWith('change-me') || s.startsWith('dev-'))) {
      throw new Error('Refusing to start: production secrets must be strong (>= 32 chars) and not defaults');
    }
    // ALLOW_DEMO_MODE is a narrow, explicit escape hatch — ONLY for showing a
    // deployed pilot to a client before real MSG91/Razorpay accounts exist.
    // It relaxes exactly two checks (fake OTP, sandbox payments) and nothing
    // else. Remove this env var before any real customer uses the deployment.
    const demoMode = process.env.ALLOW_DEMO_MODE === 'true';
    if (!demoMode && config.payments.provider === 'sandbox') {
      throw new Error('Refusing to start: PAYMENT_PROVIDER=sandbox is not allowed in production (set ALLOW_DEMO_MODE=true for a pilot without real payments yet)');
    }
    if (!demoMode && config.otp.provider === 'console') {
      throw new Error('Refusing to start: OTP_PROVIDER=console is not allowed in production (set ALLOW_DEMO_MODE=true for a pilot without real SMS OTP yet)');
    }
    if (demoMode && (config.payments.provider === 'sandbox' || config.otp.provider === 'console')) {
      // eslint-disable-next-line no-console
      console.warn(
        `[DEMO MODE] ALLOW_DEMO_MODE=true — running in production with` +
        `${config.otp.provider === 'console' ? ' fake OTP (logged to the server console, not sent by SMS)' : ''}` +
        `${config.payments.provider === 'sandbox' ? ' sandbox/fake payments' : ''}` +
        `. This must never be used with real customers — remove ALLOW_DEMO_MODE and configure MSG91/Razorpay before going live.`
      );
    }
    config.otp.devEcho = demoMode ? config.otp.devEcho : false;
    if (config.otp.devFixedCode) throw new Error('Refusing to start: OTP_DEV_FIXED_CODE must not be set in production');
    if (config.throttle.disabled) throw new Error('Refusing to start: THROTTLE_DISABLED must not be set in production');
  }
  if (config.otp.devFixedCode && !/^\d{6}$/.test(config.otp.devFixedCode)) throw new Error('OTP_DEV_FIXED_CODE must be exactly 6 digits');
  // A fixed code is only ever honoured with the console (development) provider.
  if (config.otp.provider !== 'console') config.otp.devFixedCode = undefined;
  if (config.otp.provider !== 'console') config.otp.devEcho = false;
  if (config.payments.provider === 'razorpay' && (!config.payments.key || !config.payments.secret)) {
    throw new Error('PAYMENT_GATEWAY_KEY and PAYMENT_GATEWAY_SECRET are required for razorpay');
  }
  if (!['console', 'smtp'].includes(config.mail.provider)) throw new Error('Unknown MAIL_PROVIDER');
  if (config.mail.provider === 'smtp') {
    if (!config.mail.host || !config.mail.from) throw new Error('SMTP_HOST and MAIL_FROM are required');
    if (!!config.mail.user !== !!config.mail.password) throw new Error('Set both SMTP_USER and SMTP_PASSWORD');
    if (!Number.isInteger(config.mail.port) || config.mail.port < 1 || config.mail.port > 65535) throw new Error('Invalid SMTP_PORT');
  }
  if (!['console', 'msg91'].includes(config.otp.provider)) throw new Error('Unknown OTP_PROVIDER');
  if (!['sandbox', 'razorpay'].includes(config.payments.provider)) throw new Error('Unknown PAYMENT_PROVIDER');
  return config;
}

export const APP_CONFIG = Symbol('APP_CONFIG');
