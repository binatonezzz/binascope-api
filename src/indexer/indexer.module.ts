import { Module } from '@nestjs/common';
import { ContractsModule } from '../contracts/contracts.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { IndexerService } from './indexer.service';

@Module({
  imports: [ContractsModule, WebhooksModule],
  providers: [IndexerService],
  exports: [IndexerService],
})
export class IndexerModule {}
