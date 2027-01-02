import { Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';

export type Email = { to: string; subject: string; text: string; html: string };

// UNKNOWN means that the connection broke after the email left, so it may still arrive.
export type Delivery = 'SENT' | 'NOT_SENT' | 'UNKNOWN';

// The accounts service waits 5 seconds for a code to be sent, so each of the two steps gets 2.
const stepMs = 2000;

async function inTime<T>(step: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The email service is too slow')), stepMs);
  });
  try {
    return await Promise.race([step, tooLate]);
  } finally {
    clearTimeout(timer);
  }
}

// Sends our emails through any email service that speaks SMTP.
export class Mailer {
  private readonly logger = new Logger(Mailer.name);
  private readonly service;

  constructor(
    url: string,
    private readonly from: string,
  ) {
    this.service = createTransport({
      url,
      connectionTimeout: stepMs,
      greetingTimeout: stepMs,
      socketTimeout: stepMs,
    });
  }

  async send(email: Email): Promise<Delivery> {
    try {
      // Connects and signs in, but sends nothing yet. So if this fails, nothing was sent.
      await inTime(this.service.verify());
    } catch (error) {
      return this.failed('NOT_SENT', error);
    }
    try {
      await inTime(this.service.sendMail({ from: this.from, ...email }));
      return 'SENT';
    } catch (error) {
      // With a response code, the service itself said no. Without one, we can't know.
      const isRefused = error instanceof Error && 'responseCode' in error && error.responseCode;
      return this.failed(isRefused ? 'NOT_SENT' : 'UNKNOWN', error);
    }
  }

  // The cause can contain the person's email address, so only its code is logged.
  private failed(delivery: Delivery, error: unknown): Delivery {
    const code = error instanceof Error && 'code' in error ? error.code : 'TOO_SLOW';
    this.logger.error(`An email was not sent for sure (${delivery}, ${code})`);
    return delivery;
  }
}
