import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: 3,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: 'http://localhost:4319',
    viewport: { width: 390, height: 780 },
    hasTouch: true,
    serviceWorkers: 'block',
    timezoneId: 'America/New_York',
    locale: 'en-US',
    contextOptions: { reducedMotion: 'reduce' },
    actionTimeout: 8_000,
  },
  // 4319: no account needed. 4321: with sign-in, against a server that the tests fake.
  webServer: [
    { command: 'npx vite preview --outDir dist-test --port 4319 --strictPort', port: 4319, reuseExistingServer: false },
    { command: 'npx vite preview --outDir dist-test-auth --port 4321 --strictPort', port: 4321, reuseExistingServer: false },
  ],
});
