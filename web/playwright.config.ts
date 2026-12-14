import { defineConfig, devices } from '@playwright/test';

// Every iPhone browser, Chrome included, runs Apple's WebKit engine, so the
// dashboard is tested in Playwright's WebKit at an iPhone's size and touch.
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  outputDir: process.env.E2E_OUTPUT_DIR ?? 'test-results',
  // WebKit on Windows draws WebGL on the graphics card, through a driver whose
  // worker threads start at Idle priority and starve while anything else keeps
  // the processors busy; global-setup.ts raises them. Pages still run one at a
  // time: more than one worker has not been tried with that watcher in place.
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  use: {
    ...devices['iPhone 15 Pro'],
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
  },
  projects: [{ name: 'iphone-webkit', use: { browserName: 'webkit' } }],
});
