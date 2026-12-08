import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Contract, SorobanEvent } from '@prisma/client';
import { rpc } from '@stellar/stellar-sdk';
import { ContractsService } from '../contracts/contracts.service';
import { DecoderService } from '../decoder/decoder.service';
import { scValToBase64 } from '../decoder/scval';
import { PrismaService } from '../prisma/prisma.service';
import { RpcService } from '../stellar/rpc.service';
import { WebhookDispatcherService } from '../webhooks/webhook-dispatcher.service';

/** Safety valve so a single contract can never monopolise a tick. */
const MAX_PAGES_PER_CONTRACT = 25;

/**
 * The multi-contract event indexer.
 *
 * On every tick it (a) refreshes the registry every N ticks, then (b) polls
 * `getEvents` for each active contract using a persisted per-contract cursor.
 * Events are decoded and upserted idempotently, the cursor is advanced after
 * every page (so a crash resumes exactly where it left off), and matching
 * webhook deliveries are enqueued.
 *
 * When a contract has no cursor yet, indexing backfills from the contract's
 * registration ledger, clamped to the RPC retention window.
 */
@Injectable()
export class IndexerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IndexerService.name);
  private readonly enabled: boolean;
  private readonly pollIntervalMs: number;
  private readonly pageLimit: number;
  private readonly retentionLedgers: number;
  private readonly registryRefreshTicks: number;

  private timer?: NodeJS.Timeout;
  private running = false;
  private ticks = 0;
  /** Most recent `oldestLedger` the RPC told us about; used to clamp backfill. */
  private observedOldestLedger = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly contracts: ContractsService,
    private readonly rpc: RpcService,
    private readonly decoder: DecoderService,
    private readonly webhooks: WebhookDispatcherService,
    config: ConfigService,
  ) {
    this.enabled = config.get<boolean>('indexer.enabled') ?? true;
    this.pollIntervalMs = config.get<number>('indexer.pollIntervalMs') ?? 5000;
    this.pageLimit = config.get<number>('indexer.pageLimit') ?? 100;
    this.retentionLedgers =
      config.get<number>('indexer.retentionLedgers') ?? 120_960;
    this.registryRefreshTicks =
      config.get<number>('indexer.registryRefreshTicks') ?? 20;
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.log('Indexer is disabled (INDEXER_ENABLED=false)');
      return;
    }
    this.timer = setInterval(() => void this.safeTick(), this.pollIntervalMs);
    void this.safeTick();
    this.logger.log(`Indexer started (every ${this.pollIntervalMs}ms)`);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Run one indexer pass on demand (used by tests and the manual trigger). */
  async tick(): Promise<void> {
    this.ticks += 1;
    if (this.ticks === 1 || this.ticks % this.registryRefreshTicks === 0) {
      try {
        const result = await this.contracts.reconcileFromRegistry();
        this.logger.log(
          `Registry sync: ${result.discovered} new, ${result.updated} updated, ${result.total} total`,
        );
      } catch (error) {
        this.logger.error(`Registry sync failed: ${(error as Error).message}`);
      }
    }

    const latestLedger = await this.rpc.getLatestLedger();
    const floor = Math.max(
      1,
      latestLedger - this.retentionLedgers,
      this.observedOldestLedger,
    );

    const contracts = await this.contracts.activeContracts();
    for (const contract of contracts) {
      try {
        await this.pollContract(contract, latestLedger, floor);
      } catch (error) {
        this.logger.error(
          `Polling ${contract.contractId} failed: ${(error as Error).message}`,
        );
      }
    }
  }

  private async safeTick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.tick();
    } catch (error) {
      this.logger.error(`Indexer tick failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private async pollContract(
    contract: Contract,
    latestLedger: number,
    floor: number,
  ): Promise<void> {
    const cursor = await this.prisma.indexerCursor.upsert({
      where: { contractId: contract.contractId },
      create: {
        contractId: contract.contractId,
        backfillLedger: contract.indexedFromLedger,
      },
      update: {},
    });

    let token: string | undefined = cursor.cursor ?? undefined;
    let lastLedger = cursor.lastLedger;
    let fetchedAny = false;

    for (let page = 0; page < MAX_PAGES_PER_CONTRACT; page += 1) {
      const request: rpc.Api.GetEventsRequest = token
        ? {
            cursor: token,
            filters: [{ type: 'contract', contractIds: [contract.contractId] }],
            limit: this.pageLimit,
          }
        : {
            startLedger: Math.max(
              floor,
              cursor.lastLedger || contract.indexedFromLedger,
            ),
            filters: [{ type: 'contract', contractIds: [contract.contractId] }],
            limit: this.pageLimit,
          };

      const response = await this.rpc.getEvents(request);
      if (typeof response.oldestLedger === 'number') {
        this.observedOldestLedger = Math.max(
          this.observedOldestLedger,
          response.oldestLedger,
        );
      }

      if (response.events.length > 0) {
        fetchedAny = true;
        const stored: SorobanEvent[] = [];
        for (const event of response.events) {
          const decoded = await this.decoder.decode(
            contract.contractId,
            event.topic,
            event.value,
          );
          const row = await this.prisma.sorobanEvent.upsert({
            where: { id: event.id },
            create: {
              id: event.id,
              contractId: contract.contractId,
              ledger: event.ledger,
              ledgerClosedAt: new Date(event.ledgerClosedAt),
              txHash: event.txHash,
              type: event.type,
              eventName: decoded.eventName,
              topics: decoded.topics as never,
              data: decoded.data as never,
              rawTopics: event.topic.map(scValToBase64),
              rawValue: scValToBase64(event.value),
              inSuccessfulContractCall: event.inSuccessfulContractCall ?? true,
              decoded: decoded.decoded,
            },
            update: {
              eventName: decoded.eventName,
              topics: decoded.topics as never,
              data: decoded.data as never,
              decoded: decoded.decoded,
            },
          });
          stored.push(row);
          lastLedger = Math.max(lastLedger, event.ledger);
        }
        await this.webhooks.enqueueForEvents(stored);
      }

      if (response.cursor) token = response.cursor;

      await this.prisma.indexerCursor.update({
        where: { contractId: contract.contractId },
        data: { cursor: token ?? null, lastLedger },
      });

      if (response.events.length < this.pageLimit) break;
    }

    // If nothing came back in range mode there is simply no history to index
    // up to the chain head; move the floor forward so we do not re-scan.
    if (!fetchedAny && !cursor.cursor) {
      await this.prisma.indexerCursor.update({
        where: { contractId: contract.contractId },
        data: { lastLedger: Math.max(lastLedger, latestLedger - 1) },
      });
    }
  }
}
