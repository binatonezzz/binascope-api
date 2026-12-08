import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { contract, nativeToScVal } from '@stellar/stellar-sdk';
import { bytesToHex } from '../common/bytes';
import { RpcService } from './rpc.service';

/** A normalized entry as stored by the on-chain registry contract. */
export interface RegistryEntry {
  id: number;
  contractId: string;
  owner: string;
  name: string;
  sourceUrl: string;
  wasmHash: string;
  registeredAtLedger: number;
  updatedAtLedger: number;
  active: boolean;
}

const PAGE_SIZE = 20;
const MAX_ENTRIES = 100_000;

/**
 * Reads the SorobanScope registry contract to discover which contracts should
 * be indexed. The registry is the single source of truth; the indexer polls
 * `list(start, limit)` here and reconciles its local `Contract` table.
 */
@Injectable()
export class RegistryService {
  private readonly logger = new Logger(RegistryService.name);
  private readonly registryContractId: string;
  private specPromise: Promise<contract.Spec | null> | null = null;

  constructor(
    private readonly rpc: RpcService,
    config: ConfigService,
  ) {
    this.registryContractId =
      config.get<string>('stellar.registryContractId') ?? '';
  }

  get contractId(): string {
    return this.registryContractId;
  }

  /** Load (and memoize) the registry contract spec from its Wasm. */
  private getSpec(): Promise<contract.Spec | null> {
    if (!this.specPromise) {
      this.specPromise = (async () => {
        const wasm = await this.rpc.getContractWasm(this.registryContractId);
        if (!wasm) return null;
        try {
          return contract.Spec.fromWasm(wasm);
        } catch (error) {
          this.logger.error(
            `Failed to parse registry spec: ${(error as Error).message}`,
          );
          return null;
        }
      })();
    }
    return this.specPromise;
  }

  /** Fetch every registered contract, page by page. */
  async listEntries(): Promise<RegistryEntry[]> {
    const spec = await this.getSpec();
    if (!spec) {
      throw new Error(
        `Registry contract spec unavailable for ${this.registryContractId}`,
      );
    }

    const entries: RegistryEntry[] = [];
    let start = 0;
    for (;;) {
      const retval = await this.rpc.readContractRetval(
        this.registryContractId,
        'list',
        [nativeToScVal(start, { type: 'u32' }), nativeToScVal(PAGE_SIZE, { type: 'u32' })],
      );
      const page = spec.funcResToNative('list', retval) as unknown;
      if (!Array.isArray(page) || page.length === 0) break;

      for (const raw of page as Array<Record<string, unknown>>) {
        entries.push(this.toEntry(raw));
      }
      if (page.length < PAGE_SIZE) break;

      start += page.length;
      if (start >= MAX_ENTRIES) {
        this.logger.warn(`Registry listing truncated at ${MAX_ENTRIES} entries`);
        break;
      }
    }
    return entries;
  }

  private toEntry(raw: Record<string, unknown>): RegistryEntry {
    return {
      id: Number(raw.id),
      contractId: String(raw.contract_id),
      owner: String(raw.owner),
      name: String(raw.name),
      sourceUrl: String(raw.source_url),
      wasmHash: bytesToHex(raw.wasm_hash),
      registeredAtLedger: Number(raw.registered_at_ledger),
      updatedAtLedger: Number(raw.updated_at_ledger),
      active: Boolean(raw.active),
    };
  }
}
