import { Injectable, Logger } from '@nestjs/common';
import { contract, xdr } from '@stellar/stellar-sdk';
import { RpcService } from '../stellar/rpc.service';
import { scValToJson, symbolOrString, toJsonSafe } from './scval';

export interface DecodedEvent {
  /** Event name from the contract spec, or inferred from the topics. */
  eventName: string;
  /** Decoded topics (generic ScVal -> JSON) as an array. */
  topics: unknown;
  /** Decoded data: spec-decoded params when available, else generic JSON. */
  data: unknown;
  /** True when the value was decoded against the contract's SEP-48 spec. */
  decoded: boolean;
}

/**
 * Decodes raw Soroban event topics and data into typed JSON.
 *
 * Strategy:
 *  1. Fetch the contract's spec from its on-chain Wasm (`contractspecv0`
 *     section) and memoize it.
 *  2. Try `spec.parseEvent(topics, value)` for a typed, named decode.
 *  3. Fall back to a generic ScVal -> JSON conversion when the contract has no
 *     spec or no matching event (so unknown contracts still yield useful data).
 */
@Injectable()
export class DecoderService {
  private readonly logger = new Logger(DecoderService.name);
  private readonly specCache = new Map<string, contract.Spec | null>();
  private readonly inFlight = new Map<string, Promise<contract.Spec | null>>();

  constructor(private readonly rpc: RpcService) {}

  /** Get (and cache) the contract spec, or `null` if it cannot be loaded. */
  async getSpec(contractId: string): Promise<contract.Spec | null> {
    const cached = this.specCache.get(contractId);
    if (cached !== undefined) return cached;

    let pending = this.inFlight.get(contractId);
    if (!pending) {
      pending = this.loadSpec(contractId);
      this.inFlight.set(contractId, pending);
    }
    try {
      return await pending;
    } finally {
      this.inFlight.delete(contractId);
    }
  }

  private async loadSpec(contractId: string): Promise<contract.Spec | null> {
    const wasm = await this.rpc.getContractWasm(contractId);
    if (!wasm) {
      this.specCache.set(contractId, null);
      return null;
    }
    try {
      const spec = contract.Spec.fromWasm(wasm);
      this.specCache.set(contractId, spec);
      this.logger.debug(`Loaded contract spec for ${contractId}`);
      return spec;
    } catch (error) {
      this.logger.warn(
        `Contract ${contractId} has no usable spec: ${(error as Error).message}`,
      );
      this.specCache.set(contractId, null);
      return null;
    }
  }

  /** Drop a cached spec (e.g. after the contract was upgraded). */
  invalidate(contractId: string): void {
    this.specCache.delete(contractId);
  }

  /** Decode one event's topics and value. */
  async decode(
    contractId: string,
    topics: xdr.ScVal[],
    value: xdr.ScVal,
  ): Promise<DecodedEvent> {
    const decodedTopics = topics.map(scValToJson);
    const spec = await this.getSpec(contractId);

    if (spec) {
      let parsed: { name: string; data: Record<string, unknown> } | undefined;
      try {
        parsed = spec.parseEvent(topics, value);
      } catch (error) {
        this.logger.debug(
          `Spec parse failed for ${contractId}: ${(error as Error).message}`,
        );
      }
      if (parsed) {
        return {
          eventName: parsed.name,
          topics: decodedTopics,
          data: toJsonSafe(parsed.data),
          decoded: true,
        };
      }
    }

    return {
      eventName: inferEventName(topics),
      topics: decodedTopics,
      data: scValToJson(value),
      decoded: false,
    };
  }
}

/**
 * Best-effort event name for events that do not match a spec.
 *
 * `#[contractevent]` publishes `[contract_name, event_name, ...topic_params]`
 * while older code published `[event_name, ...]`. So if there are at least two
 * symbol/string topics the second one names the event; otherwise the first.
 */
export function inferEventName(topics: xdr.ScVal[]): string {
  const symbols = topics
    .map(symbolOrString)
    .filter((value): value is string => value !== null);
  if (symbols.length === 0) return 'unknown';
  return symbols.length >= 2 ? symbols[1] : symbols[0];
}
