import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { appModule } from './app.module.js';
import { appOptions, configure } from './configure.js';
import { Worker } from './jobs/worker.js';
import { readSettings } from './settings.js';

async function bootstrap() {
  // For local development. Settings that are already set are never replaced.
  const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const settings = readSettings(process.env);
  const app = await NestFactory.create<NestExpressApplication>(appModule(settings), {
    ...appOptions,
    abortOnError: false,
  });
  configure(app);
  await app.listen(settings.PORT);
  app.get(Worker).start();
}

bootstrap().catch((error: unknown) => {
  console.error(`The backend could not start. ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
