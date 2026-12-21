import { defineConfig, devices } from '@playwright/test'

// E2E-testit pelaavat oikeassa selaimessa oikeaa backendiä ja tietokantaa vasten.
// CI:ssä tietokanta on kertakäyttöinen Postgres-kontti (ks. .github/workflows/ci.yml), ei koskaan Neon.
// Paikallisesti: käynnistä backend ja `vite preview` itse ja anna osoite E2E_BASE_URL:ssa.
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
    // Paikallisesti voi käyttää koneen omaa selainta (esim. PW_CHANNEL=chrome), CI asentaa Chromiumin
    channel: process.env.PW_CHANNEL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    reducedMotion: 'no-preference',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
})
