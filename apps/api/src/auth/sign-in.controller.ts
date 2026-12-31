import { Body, Controller, Delete, HttpCode, HttpException, Post, Res } from '@nestjs/common';
import {
  type CodeAllowed,
  type CodeRequest,
  codeRequestSchema,
} from '@second-opinion/contracts/auth';
import type { Response } from 'express';
import { CodeLimit } from './code-limit.js';
import { PersonEmail, Public } from './signed-in.guard.js';

@Controller('sign-in')
export class SignInController {
  constructor(private readonly limit: CodeLimit) {}

  // The page asks here first, then asks the accounts service to send the code. The browser does
  // that itself, because the accounts service also limits each visitor's address.
  @Post('codes')
  @Public()
  @HttpCode(200)
  async allowCode(
    @Body({ schema: codeRequestSchema }) { email }: CodeRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<CodeAllowed> {
    const { allowed, waitSeconds } = await this.limit.take(email);
    if (!allowed) {
      response.setHeader('Retry-After', waitSeconds);
      throw new HttpException({ code: 'TOO_MANY_CODES' }, 429);
    }
    return { waitSeconds };
  }

  // The page calls this after a code was accepted, so signing in often doesn't use up the limit.
  @Delete('codes')
  async resetCodes(@PersonEmail() email: string): Promise<CodeAllowed> {
    await this.limit.reset(email);
    return { waitSeconds: 0 };
  }
}
