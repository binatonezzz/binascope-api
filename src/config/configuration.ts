import { z } from 'zod';

/**
 * Parse a boolean-ish environment variable. Note that `z.coerce.boolean()`
 * cannot be used here because it applies JavaScript truthiness, so the string
 * `"false"` would become `true`.
 */
const booleanEnv = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((value) =>
      value === undefined
        ? defaultValue
        : ['true', '1', 'yes', 'on'].includes(value.trim().toLowerCase()),
    );

/**
 * The full environment contract. Every variable the service reads is declared
 * here so that a misconfigured deployment fails fast at boot with a readable
 * message instead of at the first request.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),

  DATABASE_URL: z
    .string()
    .min(1)
    .default(
      'postgresql://sorobanscope:sorobanscope@localhost:5432/sorobanscope?schema=public',
    ),

  STELLAR_RPC_URL: z.string().default('https://soroban-testnet.stellar.org'),
  STELLAR_NETWORK_PASSPHRASE: z
    .string()
    .default('Test SDF Network ; September 2015'),
  STELLAR_NETWORK: z.string().default('testnet'),
  STELLAR_EXPLORER_BASE_URL: z
    .string()
    .default('https://stellar.expert/explorer/testnet'),
  REGISTRY_CONTRACT_ID: z
    .string()
    .min(1)
    .default('CBLDZCP2KRL5HZCFTK3SLZBEP7DBY7WRG6VXJFVTKQKNFA3CFG7U63LQ'),

  INDEXER_ENABLED: booleanEnv(true),
  INDEXER_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(5000),
  INDEXER_PAGE_LIMIT: z.coerce.number().int().min(1).max(1000).default(100),
  INDEXER_RETENTION_LEDGERS: z.coerce.number().int().min(1).default(120_960),
  INDEXER_BACKFILL_LEDGERS: z.coerce.number().int().min(1).default(17_280),
  INDEXER_REGISTRY_REFRESH_TICKS: z.coerce.number().int().min(1).default(20),

  JWT_SECRET: z.string().min(1).default('dev-only-change-me'),
  JWT_TTL_SECONDS: z.coerce.number().int().min(30).default(86_400),
  AUTH_CHALLENGE_TTL_SECONDS: z.coerce.number().int().min(30).default(300),
  HOME_DOMAIN: z.string().min(1).default('sorobanscope.local'),

  WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  WEBHOOK_BASE_BACKOFF_MS: z.coerce.number().int().min(10).default(1000),
  WEBHOOK_MAX_BACKOFF_MS: z.coerce.number().int().min(100).default(60_000),
});

export type Env = z.infer<typeof envSchema>;

/** Strongly typed, grouped application configuration. */
export interface AppConfig {
  nodeEnv: Env['NODE_ENV'];
  port: number;
  corsOrigins: string[];
  database: {
    url: string;
  };
  stellar: {
    rpcUrl: string;
    networkPassphrase: string;
    network: string;
    explorerBaseUrl: string;
    registryContractId: string;
  };
  indexer: {
    enabled: boolean;
    pollIntervalMs: number;
    pageLimit: number;
    retentionLedgers: number;
    backfillLedgers: number;
    registryRefreshTicks: number;
  };
  auth: {
    jwtSecret: string;
    jwtTtlSeconds: number;
    challengeTtlSeconds: number;
    homeDomain: string;
  };
  webhook: {
    maxAttempts: number;
    baseBackoffMs: number;
    maxBackoffMs: number;
  };
}

/** Default export consumed by `ConfigModule.forRoot({ load: [configuration] })`. */
export function configuration(): AppConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;

  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    database: {
      url: env.DATABASE_URL,
    },
    stellar: {
      rpcUrl: env.STELLAR_RPC_URL,
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE,
      network: env.STELLAR_NETWORK,
      explorerBaseUrl: env.STELLAR_EXPLORER_BASE_URL,
      registryContractId: env.REGISTRY_CONTRACT_ID,
    },
    indexer: {
      enabled: env.INDEXER_ENABLED,
      pollIntervalMs: env.INDEXER_POLL_INTERVAL_MS,
      pageLimit: env.INDEXER_PAGE_LIMIT,
      retentionLedgers: env.INDEXER_RETENTION_LEDGERS,
      backfillLedgers: env.INDEXER_BACKFILL_LEDGERS,
      registryRefreshTicks: env.INDEXER_REGISTRY_REFRESH_TICKS,
    },
    auth: {
      jwtSecret: env.JWT_SECRET,
      jwtTtlSeconds: env.JWT_TTL_SECONDS,
      challengeTtlSeconds: env.AUTH_CHALLENGE_TTL_SECONDS,
      homeDomain: env.HOME_DOMAIN,
    },
    webhook: {
      maxAttempts: env.WEBHOOK_MAX_ATTEMPTS,
      baseBackoffMs: env.WEBHOOK_BASE_BACKOFF_MS,
      maxBackoffMs: env.WEBHOOK_MAX_BACKOFF_MS,
    },
  };
}

export default configuration;
