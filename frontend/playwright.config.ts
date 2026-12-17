import { defineConfig, devices } from '@playwright/test';

/**
 * Browser acceptance tests. They start their own API (port 4100, disposable
 * gold_savings_e2e_test database, reseeded on every run) and Vite dev server
 * (port 5174), so a running development stack on 4000/5173 is left alone.
 *
 *   npm run test:e2e
 */
const apiPort = process.env.E2E_API_PORT ?? '4100';
const webPort = process.env.E2E_WEB_PORT ?? '5174';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${webPort}`,
    extraHTTPHeaders: { 'X-Store-Id': 'premium-jewellers' },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /customer.*spec\.ts/ },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } }, testMatch: /admin.*spec\.ts/ },
  ],
  webServer: [
    {
      command: 'node e2e/start-api.mjs',
      url: `http://localhost:${apiPort}/api/health`,
      timeout: 240_000,
      reuseExistingServer: process.env.E2E_REUSE === '1',
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `npx vite --port ${webPort} --strictPort`,
      url: `http://localhost:${webPort}`,
      timeout: 60_000,
      reuseExistingServer: process.env.E2E_REUSE === '1',
      env: { VITE_DEV_API_PROXY: `http://localhost:${apiPort}`, VITE_STORE_ID: 'premium-jewellers' },
    },
  ],
});
