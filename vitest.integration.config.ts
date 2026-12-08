import { defineConfig } from 'vitest/config';

/**
 * Integration tests. These talk to a real PostgreSQL instance (the one from
 * `docker-compose.yml`) and are therefore kept out of the default `pnpm test`
 * run so that unit tests never require a database.
 *
 *   docker compose up -d postgres
 *   pnpm test:integration
 */
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/integration/**/*.e2e-spec.ts'],
    hookTimeout: 30_000,
    testTimeout: 30_000,
    fileParallelism: false,
  },
});
