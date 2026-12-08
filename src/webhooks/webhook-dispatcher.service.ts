import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, SorobanEvent } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { buildSignatureHeader, delay } from './signature';

interface AttemptResult {
  ok: boolean;
  status?: number;
  error?: string;
}

/**
 * Delivers HMAC-signed webhook payloads with exponential backoff and records
 * every attempt in the `WebhookDelivery` log.
 *
 * Deliveries run as fire-and-forget tasks (not awaited by the indexer tick) so
 * a slow subscriber endpoint never stalls event ingestion. Pending deliveries
 * are resumed on boot, which makes the pipeline restart-safe.
 */
@Injectable()
export class WebhookDispatcherService implements OnModuleInit {
  private readonly logger = new Logger(WebhookDispatcherService.name);
  private readonly inFlight = new Set<string>();
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly requestTimeoutMs = 10_000;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.maxAttempts = config.get<number>('webhook.maxAttempts') ?? 5;
    this.baseBackoffMs = config.get<number>('webhook.baseBackoffMs') ?? 1000;
    this.maxBackoffMs = config.get<number>('webhook.maxBackoffMs') ?? 60_000;
  }

  async onModuleInit(): Promise<void> {
    await this.resumePending();
  }

  /** Re-queue deliveries that were still pending when the process stopped. */
  async resumePending(): Promise<void> {
    const pending = await this.prisma.webhookDelivery.findMany({
      where: { status: 'pending', attempts: { lt: this.maxAttempts } },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
      take: 1000,
    });
    if (pending.length > 0) {
      this.logger.log(`Resuming ${pending.length} pending webhook deliveries`);
      for (const delivery of pending) void this.process(delivery.id);
    }
  }

  /** Create pending deliveries for matching webhooks and start delivering. */
  async enqueueForEvents(events: SorobanEvent[]): Promise<void> {
    if (events.length === 0) return;

    for (const event of events) {
      const hooks = await this.prisma.webhook.findMany({
        where: {
          contractId: event.contractId,
          active: true,
          OR: [{ eventName: null }, { eventName: event.eventName }],
        },
        select: { id: true },
      });

      for (const hook of hooks) {
        const delivery = await this.prisma.webhookDelivery.upsert({
          where: {
            webhookId_eventId: { webhookId: hook.id, eventId: event.id },
          },
          create: { webhookId: hook.id, eventId: event.id, status: 'pending' },
          update: {},
          select: { id: true, status: true },
        });
        if (delivery.status === 'pending') void this.process(delivery.id);
      }
    }
  }

  private async process(deliveryId: string): Promise<void> {
    if (this.inFlight.has(deliveryId)) return;
    this.inFlight.add(deliveryId);

    try {
      const delivery = await this.prisma.webhookDelivery.findUnique({
        where: { id: deliveryId },
        include: { webhook: true, event: true },
      });
      if (!delivery || delivery.status !== 'pending' || !delivery.webhook.active) {
        return;
      }

      const payload = buildEventPayload(delivery.event);
      const body = JSON.stringify(payload);
      let attempts = delivery.attempts;

      while (attempts < this.maxAttempts) {
        attempts += 1;
        const result = await this.attempt(
          delivery.webhook.secret,
          delivery.webhook.url,
          delivery.id,
          delivery.event.eventName,
          body,
        );

        if (result.ok) {
          await this.prisma.webhookDelivery.update({
            where: { id: delivery.id },
            data: {
              status: 'success',
              attempts,
              responseStatus: result.status ?? null,
              error: null,
              requestBody: payload as Prisma.InputJsonValue,
              deliveredAt: new Date(),
            },
          });
          return;
        }

        const exhausted = attempts >= this.maxAttempts;
        await this.prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: exhausted ? 'failed' : 'pending',
            attempts,
            responseStatus: result.status ?? null,
            error: result.error ?? 'delivery failed',
            requestBody: payload as Prisma.InputJsonValue,
          },
        });

        if (exhausted) {
          this.logger.warn(
            `Webhook ${delivery.webhookId} delivery ${delivery.id} failed after ${attempts} attempts`,
          );
          return;
        }

        await delay(
          Math.min(this.baseBackoffMs * 2 ** (attempts - 1), this.maxBackoffMs),
        );
      }
    } catch (error) {
      this.logger.error(
        `Delivery ${deliveryId} crashed: ${(error as Error).message}`,
      );
    } finally {
      this.inFlight.delete(deliveryId);
    }
  }

  private async attempt(
    secret: string,
    url: string,
    deliveryId: string,
    eventName: string,
    body: string,
  ): Promise<AttemptResult> {
    const timestamp = Math.floor(Date.now() / 1000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'user-agent': 'SorobanScope-Webhooks/0.1',
          'x-sorobanscope-event': eventName,
          'x-sorobanscope-delivery': deliveryId,
          'x-sorobanscope-signature': buildSignatureHeader(secret, timestamp, body),
        },
        body,
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });

      if (response.ok) {
        await response.text().catch(() => '');
        return { ok: true, status: response.status };
      }
      const text = await response.text().catch(() => '');
      return {
        ok: false,
        status: response.status,
        error: `HTTP ${response.status}${text ? `: ${text.slice(0, 300)}` : ''}`,
      };
    } catch (error) {
      return { ok: false, error: (error as Error).message.slice(0, 300) };
    }
  }
}

/** The JSON body delivered to subscribers. */
export function buildEventPayload(event: SorobanEvent): Record<string, unknown> {
  return {
    id: event.id,
    contractId: event.contractId,
    ledger: event.ledger,
    ledgerClosedAt: event.ledgerClosedAt.toISOString(),
    transactionHash: event.txHash,
    type: event.type,
    eventName: event.eventName,
    topics: event.topics,
    data: event.data,
    decoded: event.decoded,
  };
}
