import { randomUUID } from 'node:crypto';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import {
  type ErrorStatus,
  errorCodes,
  type RequestError,
  requestErrorSchema,
} from '@second-opinion/contracts/errors';
import type { Response } from 'express';

function statusOf(error: unknown): ErrorStatus {
  if (!(error instanceof HttpException)) return 500;
  const status = error.getStatus();
  if (status in errorCodes) return status as ErrorStatus;
  // Broken JSON, a body that is too large and similar mistakes are all bad input.
  return status >= 400 && status < 500 ? 422 : 500;
}

// A feature sets its own code with, for example: new ConflictException({ code: 'OFFER_TAKEN' })
function codeOf(error: unknown, status: ErrorStatus): string {
  const details = error instanceof HttpException ? error.getResponse() : null;
  const own = typeof details === 'object' && details && 'code' in details ? details.code : null;
  const code = requestErrorSchema.shape.code.safeParse(own);
  return code.success ? code.data : errorCodes[status];
}

// Turns every failure into the one agreed format. The cause stays in our logs.
@Catch()
export class ErrorsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Request');

  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = statusOf(error);
    const body: RequestError = {
      status,
      code: codeOf(error, status),
      requestId: randomUUID(),
    };
    if (status >= 500) {
      const cause = error instanceof Error ? error.stack : String(error);
      this.logger.error(`${body.code} ${body.requestId}`, cause);
    }
    if (response.headersSent) {
      response.end();
      return;
    }
    response.status(status).json(body);
  }
}
