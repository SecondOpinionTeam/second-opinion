import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import {
  type CodeWait,
  type CodeWaitRequest,
  codeWaitRequestSchema,
} from '@second-opinion/contracts/auth';
import { CodeLimit } from './code-limit.js';
import { PersonEmail, Public } from './signed-in.guard.js';

@Controller('sign-in/codes')
export class SignInController {
  constructor(private readonly limit: CodeLimit) {}

  // For the countdown on the sign-in page. It only informs: the limit itself is enforced where the
  // codes are sent, in send-email.controller.ts.
  @Post('wait')
  @Public()
  @HttpCode(200)
  async readWait(
    @Body({ schema: codeWaitRequestSchema }) { email }: CodeWaitRequest,
  ): Promise<CodeWait> {
    return { waitSeconds: await this.limit.waitFor(email) };
  }

  // The page calls this after a code was accepted, so signing in often doesn't use up the limit.
  @Delete()
  async resetCodes(@PersonEmail() email: string): Promise<CodeWait> {
    await this.limit.reset(email);
    return { waitSeconds: await this.limit.waitFor(email) };
  }
}
