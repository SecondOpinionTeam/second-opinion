import {
  Controller,
  HttpCode,
  Post,
  type RawBodyRequest,
  Req,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { emailSchema } from '@second-opinion/contracts/auth';
import type { Request } from 'express';
import { Webhook } from 'standardwebhooks';
import { z } from 'zod';
import { codeEmail } from '../email/code-email.js';
import { Mailer } from '../email/mailer.js';
import { CodeLimit } from './code-limit.js';
import { Public } from './signed-in.guard.js';

// The part of Supabase's message that we use.
const messageSchema = z.object({
  user: z.object({ email: emailSchema }),
  email_data: z.object({ token: z.string(), email_action_type: z.string() }),
});

// New people get the first kind, everyone else the second. We don't use any other.
const codeKinds = ['signup', 'magiclink'];

// Supabase passes this error on to whoever asked for the email.
type Answer = Record<string, never> | { error: { http_code: number; message: string } };
const refuse = (http_code: number, message: string): Answer => ({ error: { http_code, message } });

// Supabase never sends emails itself: it asks here each time ("Send Email Hook"). So the limit
// counts every code, even for someone who skips our page and asks Supabase directly.
@Controller('hooks/send-email')
export class SendEmailController {
  constructor(
    private readonly limit: CodeLimit,
    private readonly mailer: Mailer,
    private readonly signature: Webhook,
  ) {}

  // Public, because nobody is signed in yet. The signature proves that Supabase is asking. All its
  // messages come from one address, so the limit for each address must not apply.
  @Post()
  @Public()
  @SkipThrottle()
  @HttpCode(200)
  async send(@Req() request: RawBodyRequest<Request>): Promise<Answer> {
    const { user, email_data } = this.read(request);
    // Nothing is sent, but it must not look like a refusal: Supabase asks for the other kinds only if
    // the account exists, so that would tell a stranger who has one.
    if (!codeKinds.includes(email_data.email_action_type)) return {};

    const { email } = user;
    const code = z
      .string()
      .regex(/^\d{6}$/)
      .parse(email_data.token);
    // Counted before sending, so many requests at once can't all get through.
    const countedAt = await this.limit.take(email);
    if (!countedAt) return refuse(429, 'TOO_MANY_CODES');

    const delivery = await this.mailer.send(codeEmail(email, code));
    if (delivery === 'NOT_SENT') {
      await this.limit.giveBack(email, countedAt);
      return refuse(500, 'EMAIL_NOT_SENT');
    }
    // If we can't know, the code still counts. Saying yes keeps it valid, in case it does arrive.
    return {};
  }

  private read(request: RawBodyRequest<Request>) {
    let message: unknown;
    try {
      const headers = request.headers as Record<string, string>;
      message = this.signature.verify(request.rawBody ?? '', headers);
    } catch {
      throw new UnauthorizedException();
    }
    const { success, data } = messageSchema.safeParse(message);
    if (!success) throw new UnprocessableEntityException();
    return data;
  }
}
