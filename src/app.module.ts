import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { configuration } from './config/configuration';
import { ContractsModule } from './contracts/contracts.module';
import { DecoderModule } from './decoder/decoder.module';
import { EventsModule } from './events/events.module';
import { HealthModule } from './health/health.module';
import { IndexerModule } from './indexer/indexer.module';
import { PrismaModule } from './prisma/prisma.module';
import { StellarModule } from './stellar/stellar.module';
import { WebhooksModule } from './webhooks/webhooks.module';

/**
 * Root application module. The cross-cutting modules (Prisma, Stellar, Decoder,
 * Auth) are `@Global()` so feature modules can inject their providers without
 * re-importing them, but they are still listed here so Nest instantiates them.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
    }),
    PrismaModule,
    StellarModule,
    DecoderModule,
    AuthModule,
    HealthModule,
    ContractsModule,
    EventsModule,
    WebhooksModule,
    IndexerModule,
  ],
})
export class AppModule {}
