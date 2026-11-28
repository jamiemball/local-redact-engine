// End-to-end tests of the built app (run `npm run build` first).
import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'app/test/e2e',
  timeout: 240_000,
  workers: 1,                       // each page holds the model in memory several times over
  reporter: [['list']],
  use: { acceptDownloads: true },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
