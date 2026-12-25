import { defineConfig } from '@playwright/test';

const launch = { args: ['--enable-gpu', '--ignore-gpu-blocklist'] };

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 3,
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1920, height: 1080 },
    channel: 'chromium',
    launchOptions: launch,
  },
  // A dedicated server in test mode (in-memory SQLite, deterministic draw endpoint) on port 5174.
  webServer: {
    command: 'node server/index.js --test',
    url: 'http://127.0.0.1:5174/api/health',
    reuseExistingServer: true,
  },
});
