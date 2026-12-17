import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Loads backend/.env into process.env before anything reads configuration.
 * Real environment variables always win (never overwritten), so production
 * platforms that inject env vars are unaffected.
 */
const file = join(__dirname, '..', '.env');
if (existsSync(file)) {
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
