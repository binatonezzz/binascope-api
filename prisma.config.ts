import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 configuration.
 *
 * In Prisma 7 the connection URL no longer lives in `schema.prisma`; it is read
 * here for CLI commands (migrate / studio / seed) and, at runtime, supplied to
 * `PrismaClient` through the `@prisma/adapter-pg` driver adapter (see
 * `src/prisma/prisma.service.ts`).
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
