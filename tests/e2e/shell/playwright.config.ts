import { defineConfig } from '@playwright/test';
import { testDatabaseUrl } from '../../../apps/api/test/database';

// Exercise the production bundle. Run pnpm build before pnpm test:shell.
const baseURL = 'http://127.0.0.1:3721';
const backendURL = 'http://127.0.0.1:3722';
export const accountsURL = 'http://127.0.0.1:3723';
export const database = 'shell_test';

export default defineConfig({
  testDir: '.',
  outputDir: '../../../test-results/shell',
  use: { baseURL, browserName: 'chromium' },
  webServer: [
    {
      command: 'node apps/api/test/accounts.ts 3723',
      cwd: process.cwd(),
      port: 3723,
      reuseExistingServer: false,
    },
    {
      command: `node apps/api/test/database.ts ${database} && pnpm --filter @second-opinion/api run start:prod`,
      cwd: process.cwd(),
      env: {
        PORT: '3722',
        DATABASE_URL: testDatabaseUrl(database),
        SUPABASE_INTERNAL_URL: accountsURL,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
        CODE_LIMIT_SECRET: 'test-secret-of-at-least-32-characters',
      },
      url: `${backendURL}/health`,
      reuseExistingServer: false,
    },
    {
      command: 'pnpm --filter @second-opinion/web run start -H 127.0.0.1 -p 3721',
      cwd: process.cwd(),
      env: { API_INTERNAL_URL: backendURL },
      url: baseURL,
      reuseExistingServer: false,
    },
  ],
});
