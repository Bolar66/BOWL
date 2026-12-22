import { defineConfig } from 'vitest/config';

// npm run test:database: whole games on the real server and a real PostgreSQL. In every other test the database is replaced,
// so a mistake in a query is noticed only here.
export default defineConfig({
  test: {
    include: ['tests/database/**/*.test.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 30_000,
    setupFiles: ['tests/database/setup.ts'],
    silent: 'passed-only',
  },
});
