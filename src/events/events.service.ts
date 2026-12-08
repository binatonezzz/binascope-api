import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma, SorobanEvent } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QueryEventsDto } from './dto/query-events.dto';

export interface Page<T> {
  data: T[];
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Read API over the indexed events. Pagination is cursor-based on the event id
 * (the RPC `toid`, which is lexicographically ordered), so it stays stable
 * even as new events are inserted.
 */
@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async query(dto: QueryEventsDto): Promise<Page<SorobanEvent>> {
    const limit = dto.limit ?? 50;
    const order = dto.order ?? 'desc';

    const where: Prisma.SorobanEventWhereInput = {};
    if (dto.contractId) where.contractId = dto.contractId;
    if (dto.eventName) where.eventName = dto.eventName;
    if (dto.ledgerFrom !== undefined || dto.ledgerTo !== undefined) {
      where.ledger = {};
      if (dto.ledgerFrom !== undefined) where.ledger.gte = dto.ledgerFrom;
      if (dto.ledgerTo !== undefined) where.ledger.lte = dto.ledgerTo;
    }
    if (dto.topic) {
      where.topics = { array_contains: dto.topic };
    }
    if (dto.cursor) {
      where.id = order === 'asc' ? { gt: dto.cursor } : { lt: dto.cursor };
    }

    const rows = await this.prisma.sorobanEvent.findMany({
      where,
      orderBy: { id: order },
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const data = hasMore ? rows.slice(0, limit) : rows;
    return {
      data,
      nextCursor: hasMore ? data[data.length - 1].id : null,
      hasMore,
    };
  }

  async findById(id: string): Promise<SorobanEvent> {
    const event = await this.prisma.sorobanEvent.findUnique({ where: { id } });
    if (!event) throw new NotFoundException(`Event ${id} not found`);
    return event;
  }
}
