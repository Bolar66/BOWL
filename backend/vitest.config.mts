import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The tests in tests/database need a real database and have settings of their own (vitest.database.config.mts)
    include: ['tests/{unit,integration}/**/*.test.ts'],
    environment: 'node',
    // The integration tests play in real time (rounds and reveals take seconds)
    testTimeout: 30_000,
    hookTimeout: 15_000,
    setupFiles: ['tests/setup.ts'],
    // The logs of the server are shown only for tests that failed
    silent: 'passed-only',
  },
});
