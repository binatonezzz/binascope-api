import { Injectable, Logger } from '@nestjs/common';
import type { Contract, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RegistryService } from '../stellar/registry.service';

export interface ReconcileResult {
  discovered: number;
  updated: number;
  total: number;
}

/**
 * Owns the local mirror of the on-chain registry. The indexer calls
 * {@link reconcileFromRegistry} on every registry-refresh tick to pick up new
 * or renamed contracts.
 */
@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: RegistryService,
  ) {}

  /** Pull the registry and upsert the local `Contract` table. */
  async reconcileFromRegistry(): Promise<ReconcileResult> {
    const entries = await this.registry.listEntries();
    let discovered = 0;
    let updated = 0;

    for (const entry of entries) {
      const existing = await this.prisma.contract.findUnique({
        where: { contractId: entry.contractId },
        select: { id: true },
      });

      if (!existing) {
        await this.prisma.contract.create({
          data: {
            entryId: entry.id,
            contractId: entry.contractId,
            owner: entry.owner,
            name: entry.name,
            sourceUrl: entry.sourceUrl,
            wasmHash: entry.wasmHash,
            registeredAtLedger: entry.registeredAtLedger,
            updatedAtLedger: entry.updatedAtLedger,
            active: entry.active,
            indexedFromLedger: entry.registeredAtLedger,
            cursor: {
              create: { backfillLedger: entry.registeredAtLedger },
            },
          },
        });
        discovered += 1;
        this.logger.log(
          `Discovered contract #${entry.id} ${entry.contractId} (${entry.name})`,
        );
      } else {
        await this.prisma.contract.update({
          where: { contractId: entry.contractId },
          data: {
            entryId: entry.id,
            owner: entry.owner,
            name: entry.name,
            sourceUrl: entry.sourceUrl,
            wasmHash: entry.wasmHash,
            registeredAtLedger: entry.registeredAtLedger,
            updatedAtLedger: entry.updatedAtLedger,
            active: entry.active,
          },
        });
        updated += 1;
      }
    }

    return { discovered, updated, total: entries.length };
  }

  list(): Promise<Array<Prisma.ContractGetPayload<{ include: { _count: { select: { events: true; webhooks: true } } } }>>> {
    return this.prisma.contract.findMany({
      orderBy: { entryId: 'asc' },
      include: { _count: { select: { events: true, webhooks: true } } },
    });
  }

  findById(contractId: string): Promise<Contract | null> {
    return this.prisma.contract.findUnique({ where: { contractId } });
  }

  activeContracts(): Promise<Contract[]> {
    return this.prisma.contract.findMany({
      where: { active: true },
      orderBy: { entryId: 'asc' },
    });
  }

  /** Aggregate stats for the contract detail page. */
  async stats(contractId: string): Promise<{
    eventCount: number;
    latestLedger: number | null;
    eventNames: Array<{ eventName: string; count: number }>;
  }> {
    const [eventCount, latest, grouped] = await Promise.all([
      this.prisma.sorobanEvent.count({ where: { contractId } }),
      this.prisma.sorobanEvent.findFirst({
        where: { contractId },
        orderBy: { ledger: 'desc' },
        select: { ledger: true },
      }),
      this.prisma.sorobanEvent.groupBy({
        by: ['eventName'],
        where: { contractId },
        _count: { _all: true },
        orderBy: { _count: { eventName: 'desc' } },
      }),
    ]);

    return {
      eventCount,
      latestLedger: latest?.ledger ?? null,
      eventNames: grouped.map((row) => ({
        eventName: row.eventName,
        count: row._count._all,
      })),
    };
  }
}
