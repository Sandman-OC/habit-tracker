import { defineConfig, devices } from '@playwright/test';

// Every iPhone browser, Chrome included, runs Apple's WebKit engine, so the
// dashboard is tested in Playwright's WebKit at an iPhone's size and touch.
export default defineConfig({
  testDir: 'e2e',
  outputDir: process.env.E2E_OUTPUT_DIR ?? 'test-results',
  // WebKit on Windows draws WebGL in software; several pages drawing at once
  // starve each other until PixiJS start-up times out, so pages run one at a time.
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
