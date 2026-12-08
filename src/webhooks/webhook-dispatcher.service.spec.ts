import type { SorobanEvent } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  WebhookDispatcherService,
  buildEventPayload,
} from './webhook-dispatcher.service';

const CONTRACT = 'CC44KTUVSOBTO24OXDAHLYAWLFIXBRQZVWYEG4FMBWPUZ3M55BJ2XASJ';

function event(id: string, eventName = 'Increment'): SorobanEvent {
  return {
    id,
    contractId: CONTRACT,
    ledger: 100,
    ledgerClosedAt: new Date('2025-06-01T12:00:00Z'),
    txHash: 'abc',
    type: 'contract',
    eventName,
    topics: ['counter', eventName],
    data: { amount: '1' },
    rawTopics: [],
    rawValue: 'AAAAAA==',
    inSuccessfulContractCall: true,
    decoded: true,
    createdAt: new Date('2025-06-01T12:00:00Z'),
  };
}

describe('buildEventPayload', () => {
  it('serialises an event into the documented webhook body', () => {
    expect(buildEventPayload(event('evt-1'))).toEqual({
      id: 'evt-1',
      contractId: CONTRACT,
      ledger: 100,
      ledgerClosedAt: '2025-06-01T12:00:00.000Z',
      transactionHash: 'abc',
      type: 'contract',
      eventName: 'Increment',
      topics: ['counter', 'Increment'],
      data: { amount: '1' },
      decoded: true,
    });
  });
});

describe('WebhookDispatcherService.enqueueForEvents', () => {
  let findMany: ReturnType<typeof vi.fn>;
  let upsert: ReturnType<typeof vi.fn>;
  let service: WebhookDispatcherService;

  beforeEach(() => {
    findMany = vi.fn().mockResolvedValue([{ id: 'hook-1' }, { id: 'hook-2' }]);
    upsert = vi.fn().mockResolvedValue({ id: 'delivery-1', status: 'success' });
    const prisma = {
      webhook: { findMany },
      webhookDelivery: { upsert },
    } as unknown as PrismaService;
    const config = { get: vi.fn().mockReturnValue(undefined) } as unknown as ConfigService;
    service = new WebhookDispatcherService(prisma, config);
  });

  it('does nothing for an empty event list', async () => {
    await service.enqueueForEvents([]);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('creates one delivery per matching webhook', async () => {
    await service.enqueueForEvents([event('evt-1')]);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          contractId: CONTRACT,
          active: true,
          OR: [{ eventName: null }, { eventName: 'Increment' }],
        },
      }),
    );
    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { webhookId_eventId: { webhookId: 'hook-1', eventId: 'evt-1' } },
        create: { webhookId: 'hook-1', eventId: 'evt-1', status: 'pending' },
      }),
    );
  });
});
