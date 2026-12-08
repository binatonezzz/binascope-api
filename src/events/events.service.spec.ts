import type { SorobanEvent } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service';
import { QueryEventsDto } from './dto/query-events.dto';
import { EventsService } from './events.service';

function event(id: string): SorobanEvent {
  return {
    id,
    contractId: 'CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ',
    ledger: 1,
    ledgerClosedAt: new Date('2025-01-01T00:00:00Z'),
    txHash: 'tx',
    type: 'contract',
    eventName: 'Increment',
    topics: [],
    data: {},
    rawTopics: [],
    rawValue: 'AAAAAA==',
    inSuccessfulContractCall: true,
    decoded: true,
    createdAt: new Date('2025-01-01T00:00:00Z'),
  };
}

describe('EventsService.query', () => {
  let findMany: ReturnType<typeof vi.fn>;
  let service: EventsService;

  beforeEach(() => {
    findMany = vi.fn();
    const prisma = {
      sorobanEvent: { findMany, findUnique: vi.fn() },
    } as unknown as PrismaService;
    service = new EventsService(prisma);
  });

  it('applies the default limit/order and requests one extra row', async () => {
    findMany.mockResolvedValue([event('1')]);
    const page = await service.query(new QueryEventsDto());

    expect(findMany).toHaveBeenCalledWith({
      where: {},
      orderBy: { id: 'desc' },
      take: 51,
    });
    expect(page).toEqual({
      data: [event('1')],
      nextCursor: null,
      hasMore: false,
    });
  });

  it('reports hasMore and the next cursor when a full page is returned', async () => {
    findMany.mockResolvedValue([event('a'), event('b'), event('c')]);
    const dto = Object.assign(new QueryEventsDto(), { limit: 2 });

    const page = await service.query(dto);

    expect(page.hasMore).toBe(true);
    expect(page.data.map((row) => row.id)).toEqual(['a', 'b']);
    expect(page.nextCursor).toBe('b');
  });

  it('builds a ledger range filter', async () => {
    findMany.mockResolvedValue([]);
    const dto = Object.assign(new QueryEventsDto(), {
      ledgerFrom: 10,
      ledgerTo: 20,
    });
    await service.query(dto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ledger: { gte: 10, lte: 20 } } }),
    );
  });

  it('matches a decoded topic with array_contains', async () => {
    findMany.mockResolvedValue([]);
    const dto = Object.assign(new QueryEventsDto(), { topic: 'increment' });
    await service.query(dto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { topics: { array_contains: 'increment' } } }),
    );
  });

  it('pages backwards on a cursor for the default (desc) order', async () => {
    findMany.mockResolvedValue([]);
    const dto = Object.assign(new QueryEventsDto(), { cursor: 'abc' });
    await service.query(dto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { lt: 'abc' } },
        orderBy: { id: 'desc' },
      }),
    );
  });

  it('pages forwards on a cursor for asc order', async () => {
    findMany.mockResolvedValue([]);
    const dto = Object.assign(new QueryEventsDto(), { cursor: 'abc', order: 'asc' });
    await service.query(dto);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { gt: 'abc' } },
        orderBy: { id: 'asc' },
      }),
    );
  });
});
