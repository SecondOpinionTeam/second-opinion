import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorsFilter } from './common/errors.filter.js';

// Used by the real backend and by its tests, so both follow the same rules.
export function configure(app: NestExpressApplication) {
  app.disable('x-powered-by');
  // Requests arrive through the website, so read the visitor's address from the header it passes
  // on. Hosting must add the real address to that header, or visitors could make one up.
  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  app.setGlobalPrefix('v1', { exclude: ['health'] });
  // Checks any input declared with a schema, for example: @Body({ schema: questionSchema })
  app.useGlobalPipes(new StandardSchemaValidationPipe({ errorHttpStatusCode: 422 }));
  app.useGlobalFilters(new ErrorsFilter());
  app.enableShutdownHooks();
}
