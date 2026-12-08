import { Global, Module } from '@nestjs/common';
import { RegistryService } from './registry.service';
import { RpcService } from './rpc.service';

/**
 * Global module exposing the Soroban RPC client and the registry reader to
 * every feature module (the indexer, the decoder and auth all need them).
 */
@Global()
@Module({
  providers: [RpcService, RegistryService],
  exports: [RpcService, RegistryService],
})
export class StellarModule {}
