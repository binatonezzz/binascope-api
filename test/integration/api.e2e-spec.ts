/**
 * Integration test: exercises the real HTTP stack against a real PostgreSQL
 * database (the one from `docker-compose.yml`). The indexer is disabled so the
 * test never touches the Stellar network.
 *
 *   docker compose up -d postgres
 *   pnpm prisma:deploy   # apply migrations
 *   pnpm test:integration
 */
import { ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Configure the environment before AppModule (and its ConfigModule) loads.
process.env.NODE_ENV = 'test';
process.env.INDEXER_ENABLED = 'false';
// Pick up `.env` (and `.env.test`) if the shell did not export DATABASE_URL.
for (const file of ['.env.test', '.env']) {
  try {
    process.loadEnvFile?.(file);
  } catch {
    // file not present — ignore
  }
}
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL ?? '';
if (!process.env.DATABASE_URL) {
  throw new Error(
    'Set TEST_DATABASE_URL (or DATABASE_URL) before running integration tests.',
  );
}

// Imported after the env is set so `configuration()` sees it.
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';

const CONTRACT_ID = 'C' + 'A'.repeat(55);
const OWNER = 'G' + 'A'.repeat(55);

describe('SorobanScope API (integration)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let server: Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer();

    const healthy = await prisma.ping();
    if (!healthy) {
      throw new Error(
        'PostgreSQL is not reachable. Start it with `docker compose up -d postgres` ' +
          'and apply migrations with `pnpm prisma:deploy`.',
      );
    }

    // Start from a clean slate for this contract id.
    await prisma.contract.deleteMany({ where: { contractId: CONTRACT_ID } });
    await prisma.contract.create({
      data: {
        entryId: 9001,
        contractId: CONTRACT_ID,
        owner: OWNER,
        name: 'Integration Counter',
        sourceUrl: 'https://example.com/counter',
        wasmHash: 'ab'.repeat(32),
        registeredAtLedger: 10,
        updatedAtLedger: 10,
        active: true,
        indexedFromLedger: 10,
      },
    });
    await prisma.sorobanEvent.createMany({
      data: ['evt-1', 'evt-2', 'evt-3'].map((id, index) => ({
        id: `${id}-${CONTRACT_ID}`,
        contractId: CONTRACT_ID,
        ledger: 100 + index,
        ledgerClosedAt: new Date('2025-06-01T00:00:00Z'),
        txHash: `tx-${index}`,
        type: 'contract',
        eventName: 'Increment',
        topics: ['counter', 'Increment'],
        data: { by: String(index) },
        rawTopics: ['AAAAAA=='],
        rawValue: 'AAAAAA==',
        inSuccessfulContractCall: true,
        decoded: true,
      })),
    });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.contract.deleteMany({ where: { contractId: CONTRACT_ID } });
    }
    if (app) await app.close();
  });

  it('GET /api/health reports a healthy database', async () => {
    const response = await request(server).get('/api/health').expect(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('GET /api/contracts lists the registered contract', async () => {
    const response = await request(server).get('/api/contracts').expect(200);
    const found = response.body.find(
      (row: { contractId: string }) => row.contractId === CONTRACT_ID,
    );
    expect(found).toBeDefined();
    expect(found.name).toBe('Integration Counter');
  });

  it('GET /api/contracts/:id returns the contract with stats', async () => {
    const response = await request(server)
      .get(`/api/contracts/${CONTRACT_ID}`)
      .expect(200);
    expect(response.body.stats.eventCount).toBe(3);
    expect(response.body.stats.eventNames[0]).toEqual({
      eventName: 'Increment',
      count: 3,
    });
  });

  it('GET /api/contracts/:id returns 404 for an unknown contract', async () => {
    await request(server).get(`/api/contracts/${randomUUID()}`).expect(404);
  });

  it('paginates events with a cursor', async () => {
    const first = await request(server)
      .get(`/api/events?contractId=${CONTRACT_ID}&limit=2&order=asc`)
      .expect(200);

    expect(first.body.data).toHaveLength(2);
    expect(first.body.hasMore).toBe(true);
    expect(first.body.nextCursor).toBeTruthy();

    const second = await request(server)
      .get(
        `/api/events?contractId=${CONTRACT_ID}&limit=2&order=asc&cursor=${first.body.nextCursor}`,
      )
      .expect(200);

    expect(second.body.data).toHaveLength(1);
    expect(second.body.hasMore).toBe(false);

    const ids = new Set([
      ...first.body.data.map((row: { id: string }) => row.id),
      ...second.body.data.map((row: { id: string }) => row.id),
    ]);
    expect(ids.size).toBe(3);
  });

  it('filters events by name', async () => {
    const response = await request(server)
      .get(`/api/events?contractId=${CONTRACT_ID}&eventName=DoesNotExist`)
      .expect(200);
    expect(response.body.data).toHaveLength(0);
  });

  it('GET /api/events/:id returns one event and 404s otherwise', async () => {
    const response = await request(server)
      .get(`/api/events/evt-1-${CONTRACT_ID}`)
      .expect(200);
    expect(response.body.eventName).toBe('Increment');

    await request(server).get('/api/events/nope').expect(404);
  });

  it('rejects unauthenticated webhook access', async () => {
    await request(server).get('/api/webhooks').expect(401);
  });
});
