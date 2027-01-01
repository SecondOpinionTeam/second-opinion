import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager, EntitySchema } from '@second-opinion/database';

// Each kind needs an action in worker.ts.
export type JobKind = 'EXPIRE_REQUEST';

export type JobRow = {
  id: string;
  key: string;
  kind: JobKind;
  consultationId: string;
  runAt: Date;
  status: 'WAITING' | 'DONE' | 'FAILED';
  tries: number;
  reservation: string | null;
  reservedUntil: Date | null;
  lastError: string | null;
  updatedAt: Date;
};

// How a row of app.jobs looks in our code. Migrations create the table, not this.
export const jobRows = new EntitySchema<JobRow>({
  name: 'jobs',
  columns: {
    id: { type: 'uuid', primary: true, generated: 'uuid' },
    key: { type: 'text' },
    kind: { type: 'text' },
    consultationId: { name: 'consultation_id', type: 'uuid' },
    runAt: { name: 'run_at', type: 'timestamptz' },
    status: { type: 'text' },
    tries: { type: 'integer' },
    reservation: { type: 'uuid', nullable: true },
    reservedUntil: { name: 'reserved_until', type: 'timestamptz', nullable: true },
    lastError: { name: 'last_error', type: 'text', nullable: true },
    updatedAt: { name: 'updated_at', type: 'timestamptz', updateDate: true },
  },
});

export const mostTries = 5;

// The list of timed work. It is in the database, so a restart loses nothing.
@Injectable()
export class Jobs {
  constructor(private readonly database: DataSource) {}

  // Pass the manager of the transaction that saves the related change, so one can't exist without
  // the other.
  async add(manager: EntityManager, kind: JobKind, consultationId: string, runAt: Date) {
    const key = `${kind}:${consultationId}`;
    await manager.getRepository(jobRows).insert({ key, kind, consultationId, runAt });
  }

  // Reserves one job that is due, for 30 seconds. Jobs that another worker holds are skipped. If a
  // worker crashes, its reservation ends and the next worker gets the job.
  async reserve(): Promise<JobRow | null> {
    return this.database.transaction(async (manager) => {
      const rows = manager.getRepository(jobRows);
      const job = await rows
        .createQueryBuilder('job')
        .where("job.status = 'WAITING' AND job.runAt <= now()")
        .andWhere('(job.reservedUntil IS NULL OR job.reservedUntil <= now())')
        .orderBy('job.runAt')
        .limit(1)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getOne();
      if (!job) return null;
      const change = { tries: job.tries + 1, reservation: randomUUID() };
      await rows.update(job.id, {
        ...change,
        reservedUntil: () => "now() + interval '30 seconds'",
      });
      return { ...job, ...change };
    });
  }

  // Does the work and marks the job as done together, or neither. The job stays locked until then,
  // so no other worker can take it, however long the work waits. A worker whose reservation ended,
  // and whose job another one took, does nothing.
  async complete(job: JobRow, work: (manager: EntityManager) => Promise<void>): Promise<void> {
    await this.database.transaction(async (manager) => {
      const rows = manager.getRepository(jobRows);
      const isOurs = await rows.findOne({
        where: { id: job.id, reservation: job.reservation ?? undefined },
        lock: { mode: 'pessimistic_write' },
      });
      if (!isOurs) return;
      await work(manager);
      await rows.update(job.id, {
        status: 'DONE',
        lastError: null,
        reservation: null,
        reservedUntil: null,
      });
    });
  }

  // Tries again after 2, 4, 8 and 16 seconds, then gives up. Returns whether it gave up.
  async fail(job: JobRow, reason: string): Promise<boolean> {
    const gaveUp = job.tries >= mostTries;
    const next = gaveUp
      ? { status: 'FAILED' as const }
      : { runAt: () => `now() + interval '${2 ** job.tries} seconds'` };
    // Does nothing if the reservation ended and another worker has the job now.
    await this.database
      .getRepository(jobRows)
      .update(
        { id: job.id, reservation: job.reservation ?? undefined },
        { ...next, lastError: reason.slice(0, 500), reservation: null, reservedUntil: null },
      );
    return gaveUp;
  }
}
