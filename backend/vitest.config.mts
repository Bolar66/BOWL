import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Integraatiotestit pelaavat oikeassa ajassa (kierrokset ja paljastukset kestävät sekunteja)
    testTimeout: 30_000,
    hookTimeout: 15_000,
    setupFiles: ['tests/setup.ts'],
    // Palvelimen lokit näytetään vain epäonnistuneista testeistä
    silent: 'passed-only',
  },
});
