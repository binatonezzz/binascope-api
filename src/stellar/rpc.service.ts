import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  Account,
  BASE_FEE,
  Keypair,
  Operation,
  TransactionBuilder,
  rpc,
  xdr,
} from '@stellar/stellar-sdk';

/**
 * Thin, injectable wrapper around the Soroban RPC client. All network access
 * to the Stellar node goes through here so it is easy to mock in tests.
 */
@Injectable()
export class RpcService {
  private readonly logger = new Logger(RpcService.name);
  private readonly client: rpc.Server;

  /** Network passphrase used when building/parsing transactions. */
  readonly networkPassphrase: string;

  /**
   * A random, never-funded account used as the source of read-only
   * simulations. Soroban's simulation host does not require the source account
   * to exist for a pure read call, so this avoids provisioning a funded key
   * just to query contract state.
   */
  private readonly readSource: Account;

  constructor(config: ConfigService) {
    const rpcUrl = config.get<string>('stellar.rpcUrl') ?? '';
    this.client = new rpc.Server(rpcUrl, {
      allowHttp: rpcUrl.startsWith('http://'),
    });
    this.networkPassphrase = config.get<string>('stellar.networkPassphrase') ?? '';
    this.readSource = new Account(Keypair.random().publicKey(), '0');
  }

  get server(): rpc.Server {
    return this.client;
  }

  getHealth(): Promise<rpc.Api.GetHealthResponse> {
    return this.client.getHealth();
  }

  async getLatestLedger(): Promise<number> {
    const response = await this.client.getLatestLedger();
    return response.sequence;
  }

  getEvents(
    request: rpc.Api.GetEventsRequest,
  ): Promise<rpc.Api.GetEventsResponse> {
    return this.client.getEvents(request);
  }

  /** Fetch the contract's Wasm executable, or `null` if unavailable. */
  async getContractWasm(contractId: string): Promise<Uint8Array | null> {
    try {
      return await this.client.getContractWasmByContractId(contractId);
    } catch (error) {
      this.logger.warn(
        `Could not fetch Wasm for ${contractId}: ${(error as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Simulate a read-only contract call and return its raw return value.
   * Used to read registry state without submitting a transaction.
   */
  async readContractRetval(
    contractId: string,
    fn: string,
    args: xdr.ScVal[] = [],
  ): Promise<xdr.ScVal> {
    const tx = new TransactionBuilder(this.readSource, {
      fee: BASE_FEE,
      networkPassphrase: this.networkPassphrase,
    })
      .addOperation(
        Operation.invokeContractFunction({
          contract: contractId,
          function: fn,
          args,
        }),
      )
      .setTimeout(30)
      .build();

    const simulation = await this.client.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) {
      throw new Error(
        `Simulation of ${fn} on ${contractId} failed: ${JSON.stringify(
          'error' in simulation ? simulation.error : simulation,
        )}`,
      );
    }
    return simulation.result.retval;
  }
}
