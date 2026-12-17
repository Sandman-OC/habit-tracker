import { defineConfig, devices } from '@playwright/test';

// The public demo, end to end, in WebKit at an iPhone's size as the
// dashboard's own suite runs. DEMO_URL points it at a deployed demo; without
// it, it starts the Worker locally (npm run demo's server) with the idle
// time cut to a few seconds, so the idle test can watch a sandbox go.
const url = process.env.DEMO_URL;
export const IDLE_SECONDS = 8;

export default defineConfig({
  testDir: 'e2e',
  outputDir: process.env.E2E_OUTPUT_DIR ?? 'test-results',
  workers: 1,
  reporter: 'list',
  timeout: 90_000,
  use: {
    ...devices['iPhone 15 Pro'],
    baseURL: url ?? 'http://127.0.0.1:8790',
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
  },
  projects: [{ name: 'iphone-webkit', use: { browserName: 'webkit' } }],
  webServer: url
    ? undefined
    : {
        command: `npx wrangler dev --port 8790 --var DEMO_IDLE_SECONDS:${IDLE_SECONDS}`,
        url: 'http://127.0.0.1:8790/',
        reuseExistingServer: false,
        timeout: 120_000,
      },
});
