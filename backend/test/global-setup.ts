import { assertTestDatabase } from './test-database';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

/**
 * Applies migrations to the dedicated integration-test database. Suites then
 * truncate the tables they use (see fixtures.resetDb), so no destructive reset is needed.
 */
export default async function globalSetup() {
  require('./setup-env');
  assertTestDatabase(process.env.DATABASE_URL);
  execSync('npx prisma migrate deploy', {
    cwd: join(__dirname, '..'),
    env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
    stdio: 'ignore',
  });
}
