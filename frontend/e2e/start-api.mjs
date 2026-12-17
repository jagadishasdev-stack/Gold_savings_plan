/**
 * Starts an API for the browser acceptance tests on its own disposable database.
 *
 * It migrates and reseeds E2E_DATABASE_URL (default gold_savings_e2e_test), then
 * runs the compiled API on port 4100. It refuses any database whose name does not
 * end in `_test`, so it can never wipe the development or production database.
 */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend');
const databaseUrl = process.env.E2E_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/gold_savings_e2e_test?schema=public';
const dbName = new URL(databaseUrl).pathname.slice(1);
if (!dbName.endsWith('_test')) {
  console.error(`Refusing to reseed "${dbName}": the browser-test database name must end in _test`);
  process.exit(1);
}

const env = {
  ...process.env,
  NODE_ENV: 'development',
  DATABASE_URL: databaseUrl,
  PORT: process.env.E2E_API_PORT ?? '4100',
  CORS_ORIGINS: `http://localhost:${process.env.E2E_WEB_PORT ?? '5174'}`,
  APP_PUBLIC_URL: `http://localhost:${process.env.E2E_WEB_PORT ?? '5174'}`,
  LOG_LEVEL: 'warn',
  OTP_PROVIDER: 'console',
  OTP_DEV_ECHO: 'true',
  OTP_DEV_FIXED_CODE: '235689',
  OTP_RESEND_COOLDOWN_SECONDS: '0',
  OTP_MAX_SENDS_PER_HOUR: '1000',
  PAYMENT_PROVIDER: 'sandbox',
  THROTTLE_DISABLED: 'true',
  // Fallbacks so the suite also runs where backend/.env is absent (CI); real values from the environment win.
  JWT_SECRET: process.env.JWT_SECRET ?? 'e2e-access-secret-0123456789abcdefghijklmnop',
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? 'e2e-refresh-secret-0123456789abcdefghijklmno',
  OTP_SECRET: process.env.OTP_SECRET ?? 'e2e-otp-secret-0123456789abcdefghijklmnopqrs',
  PAYMENT_WEBHOOK_SECRET: process.env.PAYMENT_WEBHOOK_SECRET ?? 'e2e-webhook-secret-0123456789abcdefghijklm',
};

function run(cmd, args) {
  const r = spawnSync(cmd, args, { cwd: backend, env, stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

run('npx', ['prisma', 'migrate', 'deploy']);
run('npx', ['tsx', 'prisma/seed.ts']);
if (process.env.E2E_SKIP_BUILD !== '1') run('npx', ['nest', 'build']);

const api = spawn('node', ['dist/main'], { cwd: backend, env, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => api.kill(signal));
api.on('exit', (code) => process.exit(code ?? 0));
