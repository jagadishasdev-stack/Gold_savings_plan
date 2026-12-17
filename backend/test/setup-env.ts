import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// Load backend/.env (without overriding real env), then point everything at the test database.
const file = join(__dirname, '..', '.env');
if (existsSync(file)) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/gold_savings_test?schema=public';
process.env.OTP_PROVIDER = 'console';
process.env.OTP_DEV_ECHO = 'true';
delete process.env.OTP_DEV_FIXED_CODE;
process.env.OTP_RESEND_COOLDOWN_SECONDS = '0';
process.env.OTP_MAX_SENDS_PER_HOUR = '1000';
process.env.PAYMENT_PROVIDER = 'sandbox';
process.env.JWT_SECRET ??= 'test-access-secret-0123456789abcdef';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-0123456789abcdef';
process.env.OTP_SECRET ??= 'test-otp-secret-0123456789abcdef';
process.env.PAYMENT_WEBHOOK_SECRET ??= 'test-webhook-secret';

process.env.MAIL_PROVIDER = 'console';
process.env.PUSH_ENABLED = 'false';
process.env.WHATSAPP_ENABLED = 'false';
