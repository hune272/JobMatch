import { defineConfig, devices } from '@playwright/test';

/** Screenshots for the README (docs/screenshots), from a fresh demo stack. See e2e/README.md. */
export default defineConfig({
  testDir: './screens',
  timeout: 300_000,
  expect: { timeout: 60_000 },
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    locale: 'ro-RO',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        channel: process.env.E2E_CHANNEL || undefined,
      },
    },
  ],
});
