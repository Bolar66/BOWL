import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Yksikkö- ja komponenttitestit (jsdom). Selaimessa pelin läpi pelaava E2E-testi on tests/e2e (Playwright).
export default defineConfig({
  plugins: [react()],
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['tests/unit/setup.ts'],
  },
})
