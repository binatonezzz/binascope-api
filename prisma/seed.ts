/**
 * Idempotent database seed.
 *
 * Seeds the two example contracts that are deployed to Stellar testnet
 * (see `contracts/deployments/testnet.json` in the `sorobanscope-contracts`
 * repo) so the web app and the query API return data immediately after
 * `pnpm prisma:migrate && pnpm seed`, without waiting for the indexer to
 * discover them from the on-chain registry.
 *
 * Running this twice is safe: every write is an `upsert` on a unique key.
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

// Load `.env` when present (Node >= 20.12); ignore a missing file.
try {
  process.loadEnvFile?.('.env');
} catch {
  // no `.env` — fall back to the default below
}

const DEFAULT_DATABASE_URL =
  'postgresql://sorobanscope:sorobanscope@localhost:5432/sorobanscope?schema=public';

const prisma = new PrismaClient({
  adapter: new PrismaPg(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL),
});

/** Deployer account from the contracts repo's testnet deployment. */
const DEPLOYER = 'GDGIIEQCZATDSWZZTXVXH2OPZKRX4B4VG7LZK6NEGAW5VUSPJTG5I6ZS';

const CONTRACTS = [
  {
    entryId: 0,
    contractId: 'CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ',
    name: 'Example Counter',
    sourceUrl: 'https://github.com/sorobanscope/sorobanscope-contracts',
    wasmHash:
      '0000000000000000000000000000000000000000000000000000000000000000',
  },
  {
    entryId: 1,
    contractId: 'CAXHLLPH6NUGJ2GZCUYRHJT32TJX6MXK32V6T3NCFZ3B3ZWUQSCFQQIZ',
    name: 'Example Token Events',
    sourceUrl: 'https://github.com/sorobanscope/sorobanscope-contracts',
    wasmHash:
      '0000000000000000000000000000000000000000000000000000000000000000',
  },
];

async function main(): Promise<void> {
  for (const entry of CONTRACTS) {
    await prisma.contract.upsert({
      where: { contractId: entry.contractId },
      update: {
        entryId: entry.entryId,
        name: entry.name,
        sourceUrl: entry.sourceUrl,
      },
      create: {
        entryId: entry.entryId,
        contractId: entry.contractId,
        owner: DEPLOYER,
        name: entry.name,
        sourceUrl: entry.sourceUrl,
        wasmHash: entry.wasmHash,
        registeredAtLedger: 0,
        updatedAtLedger: 0,
        active: true,
        indexedFromLedger: 0,
        cursor: { create: { backfillLedger: 0, lastLedger: 0 } },
      },
    });
  }

  const count = await prisma.contract.count();
  console.log(`Seeded ${CONTRACTS.length} contracts (total now ${count}).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
