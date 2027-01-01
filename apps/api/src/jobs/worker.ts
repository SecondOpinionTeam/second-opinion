import { type BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from '@second-opinion/database';
import { Consultations } from '../consultations/consultations.js';
import { type JobKind, type JobRow, Jobs, mostTries } from './jobs.js';

// Does the jobs that are due, one after another. Several copies of the backend can run at once.
@Injectable()
export class Worker implements BeforeApplicationShutdown {
  private readonly logger = new Logger('Worker');
  private timer?: NodeJS.Timeout;
  private round: Promise<void> = Promise.resolve();
  private stopped = false;
  private lostDatabase = false;

  // An action must check that its job still makes sense, and make every change with the manager it
  // gets, so that the change and the job are saved together. It must not call another service,
  // because a database transaction is open.
  private readonly actions: Record<
    JobKind,
    (job: JobRow, manager: EntityManager) => Promise<void>
  > = {
    EXPIRE_REQUEST: (job, manager) => this.consultations.expire(manager, job.consultationId),
  };

  constructor(
    private readonly jobs: Jobs,
    private readonly consultations: Consultations,
  ) {}

  // Looks for jobs every second.
  start() {
    this.timer = setTimeout(() => {
      this.round = this.look().finally(() => {
        if (!this.stopped) this.start();
      });
    }, 1000);
  }

  // Finishes the current job first.
  async beforeApplicationShutdown() {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.round;
  }

  async runDueJobs(): Promise<void> {
    while (!this.stopped) {
      const job = await this.jobs.reserve();
      if (!job) return;
      await this.run(job);
    }
  }

  private async run(job: JobRow) {
    try {
      // The backend stopped in the middle of this job every time, so the job may be the cause.
      if (job.tries > mostTries) throw new Error('The backend stopped during every try');
      await this.jobs.complete(job, (manager) => this.actions[job.kind](job, manager));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const gaveUp = await this.jobs.fail(job, reason);
      const text = `${job.key} failed on try ${job.tries}: ${reason}`;
      if (gaveUp) this.logger.error(`${text}. Gave up.`);
      else this.logger.warn(text);
    }
  }

  // The database may be away for a moment. Says so once and keeps looking.
  private async look() {
    try {
      await this.runDueJobs();
      this.lostDatabase = false;
    } catch (error) {
      if (!this.lostDatabase) this.logger.error('Could not work on the jobs', error);
      this.lostDatabase = true;
    }
  }
}
