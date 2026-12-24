import { defineConfig, devices } from '@playwright/test'

// The E2E tests play in a real browser against a real backend and database. In CI the database is a throwaway
// Postgres container (see .github/workflows/ci.yml), never Neon. Locally: start the backend and `vite
// preview` yourself and give the address in E2E_BASE_URL.
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:4173'

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    // Locally the browser of the computer can be used (e.g. PW_CHANNEL=chrome); CI installs Chromium
    channel: process.env.PW_CHANNEL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'no-preference',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    // The computer that runs the tests has no graphics card, so every pixel of the 3D games is drawn by the processor. At
    // the density of the real screen the games would draw four times as many of them.
    { name: 'mobile', use: { ...devices['Pixel 7'], deviceScaleFactor: 1 } },
    // The engine of Safari: every browser of an iPhone uses it
    { name: 'iphone', use: { ...devices['iPhone 14'], channel: undefined } },
  ],
})
