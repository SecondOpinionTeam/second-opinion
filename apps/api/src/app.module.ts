import { type DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { DataSource } from '@second-opinion/database';
import { Webhook } from 'standardwebhooks';
import { Accounts } from './auth/accounts.js';
import { CodeLimit, codeLimitRows } from './auth/code-limit.js';
import { MeController } from './auth/me.controller.js';
import { accountRows, Profiles, profileRows } from './auth/profiles.js';
import { RoleGuard } from './auth/role.guard.js';
import { SendEmailController } from './auth/send-email.controller.js';
import { SignInController } from './auth/sign-in.controller.js';
import { SignedInGuard } from './auth/signed-in.guard.js';
import { consultationRows } from './consultations/consultation-rows.js';
import { ConsultationsController } from './consultations/consultations.controller.js';
import { Consultations } from './consultations/consultations.js';
import { DatabaseModule } from './database.module.js';
import { Mailer } from './email/mailer.js';
import { ApplicationsController } from './experts/applications.controller.js';
import { Applications, applicationRows } from './experts/applications.js';
import { DecisionsController } from './experts/decisions.controller.js';
import { Decisions, decisionRows } from './experts/decisions.js';
import { HealthController } from './health.controller.js';
import { Jobs, jobRows } from './jobs/jobs.js';
import { Worker } from './jobs/worker.js';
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
      DatabaseModule.register(settings.DATABASE_URL, [
        accountRows,
        profileRows,
        codeLimitRows,
        consultationRows,
        jobRows,
        applicationRows,
        decisionRows,
      ]),
      ThrottlerModule.forRoot([{ ttl: 60_000, limit: requestsPerMinute }]),
    ],
    controllers: [
      HealthController,
      PilotOfferController,
      SignInController,
      SendEmailController,
      MeController,
      ConsultationsController,
      ApplicationsController,
      DecisionsController,
    ],
    providers: [
      Profiles,
      Consultations,
      Applications,
      Decisions,
      Jobs,
      Worker,
      {
        provide: CodeLimit,
        useFactory: (database: DataSource) => new CodeLimit(database, settings.CODE_LIMIT_SECRET),
        inject: [DataSource],
      },
      { provide: Mailer, useValue: new Mailer(settings.SMTP_URL, settings.EMAIL_FROM) },
      { provide: Webhook, useValue: new Webhook(settings.EMAIL_HOOK_SECRET) },
      {
        provide: Accounts,
        useValue: new Accounts(
          settings.SUPABASE_INTERNAL_URL,
          settings.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        ),
      },
      // These run in this order on every request: the limit, the sign-in check, then the role.
      { provide: APP_GUARD, useClass: ThrottlerGuard },
      { provide: APP_GUARD, useClass: SignedInGuard },
      { provide: APP_GUARD, useClass: RoleGuard },
    ],
  };
}
