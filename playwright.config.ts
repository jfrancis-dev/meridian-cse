import { defineConfig, devices } from '@playwright/test';

// Uses the Chrome already on this computer. Start the app first, then: npm run e2e
export default defineConfig({
  testDir: 'e2e',
  timeout: 45_000,
  expect: { timeout: 15_000 }, // the first request may have to wake the database
  workers: 2,
  reporter: 'list',
  use: {
    ...devices['iPhone SE'],
    defaultBrowserType: 'chromium',
    channel: 'chrome',
    viewport: { width: 375, height: 667 },
    baseURL: process.env['E2E_URL'] ?? 'http://localhost:4200',
    screenshot: 'only-on-failure',
  },
});
