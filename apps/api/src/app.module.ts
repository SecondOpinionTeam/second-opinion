import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DatabaseModule } from './database.module.js';
import { HealthController } from './health.controller.js';
import { PilotOfferController } from './pricing/pilot-offer.controller.js';
import type { Settings } from './settings.js';

// Per network address. Kept generous because many phones on mobile data share one address.
// Counted in memory, so each running copy of the backend counts separately.
export const requestsPerMinute = 100;

@Module({})
class AppModule {}

export function appModule(settings: Settings): DynamicModule {
  return {
    module: AppModule,
    imports: [
      DatabaseModule.register(settings.DATABASE_URL),
      ThrottlerModule.forRoot([{ ttl: 60_000, limit: requestsPerMinute }]),
    ],
    controllers: [HealthController, PilotOfferController],
    providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
  };
}
