import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { DataSource } from '@second-opinion/database';
import { vi } from 'vitest';
import { appModule } from '../src/app.module.js';
import { Consultations } from '../src/consultations/consultations.js';
import { Jobs, mostTries } from '../src/jobs/jobs.js';
import { Worker } from '../src/jobs/worker.js';
import { hookSecret } from './accounts.js';
import { appDatabaseUrl, createTestDatabase, openTestDatabase } from './database.js';

const database = 'jobs_test';
const question = { model: 'ThinkPad T480', purpose: 'STUDY', question: 'Is it fair?' } as const;

describe('timed jobs', () => {
  let app: NestExpressApplication;
  let jobs: Jobs;
  let consultations: Consultations;
  let worker: Worker;
  // Prepares and checks things the app's own account can't.
  let owner: DataSource;
  const query = (sql: string, values: unknown[] = []) => owner.query(sql, values);

  // The worker doesn't start by itself here, so each test decides when it looks for jobs.
  async function startBackend() {
    const module = await Test.createTestingModule({
      imports: [
        appModule({
          DATABASE_URL: appDatabaseUrl(database),
          SUPABASE_INTERNAL_URL: 'http://127.0.0.1:1',
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
          CODE_LIMIT_SECRET: 'test-secret-of-at-least-32-characters',
          EMAIL_HOOK_SECRET: hookSecret,
          SMTP_URL: 'smtp://127.0.0.1:1',
          EMAIL_FROM: 'codes@example.test',
          PORT: 4000,
        }),
      ],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    await app.init();
    jobs = app.get(Jobs);
    consultations = app.get(Consultations);
    worker = app.get(Worker);
  }

  beforeAll(async () => {
    await createTestDatabase(database);
    owner = await openTestDatabase(database);
  });
  afterAll(() => owner.destroy());
  beforeEach(startBackend);
  afterEach(async () => {
    await query('TRUNCATE app.jobs, app.consultations, app.profiles CASCADE');
    await app.close();
  });

  async function person(): Promise<string> {
    const [{ id }] = await query(
      `INSERT INTO app.profiles (id, name, terms_accepted_at)
       VALUES (gen_random_uuid(), 'Ayesha', now()) RETURNING id`,
    );
    return id;
  }
  const ask = async () => (await consultations.create(await person(), randomUUID(), question)).id;

  // Pretends that time has passed, for the request and its job.
  async function pass(id: string, seconds: number) {
    const earlier = (column: string) => `${column} = ${column} - $2 * interval '1 second'`;
    await query(
      `UPDATE app.consultations SET ${earlier('created_at')}, ${earlier('connect_by')} WHERE id = $1`,
      [id, seconds],
    );
    await query(
      `UPDATE app.jobs SET ${earlier('run_at')}, ${earlier('reserved_until')}
       WHERE consultation_id = $1`,
      [id, seconds],
    );
  }
  const requestOf = async (id: string) =>
    (await query('SELECT status, reason, revision FROM app.consultations WHERE id = $1', [id]))[0];
  const jobOf = async (id: string) =>
    (
      await query(
        'SELECT status, tries, reservation, last_error FROM app.jobs WHERE consultation_id = $1',
        [id],
      )
    )[0];
  const expired = { status: 'EXPIRED', reason: 'MATCH_TIMEOUT', revision: 2 };

  it('closes a request after two minutes, though nobody looks at it', async () => {
    const id = await ask();
    await pass(id, 115);
    await worker.runDueJobs();
    expect(await requestOf(id)).toMatchObject({ status: 'SEARCHING', revision: 1 });
    expect(await jobOf(id)).toMatchObject({ status: 'WAITING', tries: 0 });

    await pass(id, 5.01);
    await worker.runDueJobs();
    expect(await requestOf(id)).toEqual(expired);
    expect(await jobOf(id)).toMatchObject({ status: 'DONE', tries: 1, reservation: null });
  });

  it('plans the job just after the deadline, never before', async () => {
    const id = await ask();
    const [{ late }] = await query(
      `SELECT extract(epoch FROM j.run_at - c.connect_by)::float AS late
       FROM app.jobs j JOIN app.consultations c ON c.id = j.consultation_id WHERE c.id = $1`,
      [id],
    );
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThanOrEqual(0.001);
  });

  it('saves the request and its job together, or neither', async () => {
    const add = jobs.add.bind(jobs);
    vi.spyOn(jobs, 'add').mockImplementationOnce(async (...details) => {
      await add(...details);
      throw new Error('stopped before the end');
    });
    await expect(ask()).rejects.toThrow('stopped before the end');
    const [left] = await query(`SELECT (SELECT count(*) FROM app.jobs)::int AS jobs,
      (SELECT count(*) FROM app.consultations)::int AS requests`);
    expect(left).toEqual({ jobs: 0, requests: 0 });
  });

  it('gives each job to one worker only', async () => {
    const ids = await Promise.all([ask(), ask(), ask()]);
    for (const id of ids) await pass(id, 121);
    const expire = vi.spyOn(consultations, 'expire');
    const workers = Array.from({ length: 8 }, () => new Worker(jobs, consultations));
    await Promise.all(workers.map((one) => one.runDueJobs()));
    expect(expire.mock.calls.map(([, id]) => id).sort()).toEqual([...ids].sort());
    for (const id of ids) expect(await jobOf(id)).toMatchObject({ status: 'DONE', tries: 1 });
  });

  it('continues after the backend stops in the middle of a job', async () => {
    const id = await ask();
    await pass(id, 121);
    const abandoned = await jobs.reserve();
    if (!abandoned) throw new Error('Nothing to reserve');
    await app.close();

    await startBackend();
    await worker.runDueJobs();
    // Still reserved, in case the first one is only slow.
    expect(await requestOf(id)).toMatchObject({ status: 'SEARCHING' });
    await pass(id, 30);
    const second = await jobs.reserve();
    // The first one turns out to be alive after all. It can't touch the job any more.
    const late = vi.fn(async () => {});
    await jobs.complete(abandoned, late);
    expect(late).not.toHaveBeenCalled();
    await jobs.fail(abandoned, 'too late');
    expect(await jobOf(id)).toMatchObject({ status: 'WAITING', reservation: second?.reservation });
    await pass(id, 30);
    await worker.runDueJobs();
    expect(await requestOf(id)).toEqual(expired);
    expect(await jobOf(id)).toMatchObject({ status: 'DONE', tries: 3 });
  });

  it('lets a slow worker finish, and nobody else does the same job meanwhile', async () => {
    const id = await ask();
    await pass(id, 121);
    const job = await jobs.reserve();
    if (!job) throw new Error('Nothing to reserve');
    // Its 30 seconds are over, but it is still working.
    await pass(id, 31);
    const expire = vi.spyOn(consultations, 'expire');
    let goOn = () => {};
    const slow = new Promise<void>((resolve) => {
      goOn = resolve;
    });
    const started = vi.fn();
    const first = jobs.complete(job, async (manager) => {
      started();
      await slow;
      await consultations.expire(manager, id);
    });
    await expect.poll(() => started.mock.calls.length).toBe(1);
    await new Worker(jobs, consultations).runDueJobs();
    expect(expire).not.toHaveBeenCalled();
    expect(await jobOf(id)).toMatchObject({ status: 'WAITING', tries: 1 });

    goOn();
    await first;
    expect(expire).toHaveBeenCalledOnce();
    expect(await requestOf(id)).toEqual(expired);
    expect(await jobOf(id)).toMatchObject({ status: 'DONE', tries: 1, reservation: null });
  });

  it('undoes a change when its job fails halfway', async () => {
    const id = await ask();
    await pass(id, 121);
    const expire = consultations.expire.bind(consultations);
    vi.spyOn(consultations, 'expire').mockImplementationOnce(async (manager, request) => {
      await expire(manager, request);
      throw new Error('stopped halfway');
    });
    await worker.runDueJobs();
    expect(await requestOf(id)).toMatchObject({ status: 'SEARCHING', revision: 1 });
    expect(await jobOf(id)).toMatchObject({ status: 'WAITING', last_error: 'stopped halfway' });
    await pass(id, 2);
    await worker.runDueJobs();
    expect(await requestOf(id)).toEqual(expired);
  });

  it('never closes a live call, and ends one that did not connect in time', async () => {
    const [live, connecting] = [await ask(), await ask()];
    const accept = (id: string, expert: string, set: string) =>
      query(`UPDATE app.consultations SET expert_id = $2, ${set} WHERE id = $1`, [id, expert]);
    await accept(
      live,
      await person(),
      "status = 'LIVE', started_at = now(), ends_at = now() + interval '5 minutes'",
    );
    await accept(connecting, await person(), "status = 'CONNECTING'");
    for (const id of [live, connecting]) await pass(id, 121);
    await worker.runDueJobs();
    expect(await requestOf(live)).toEqual({ status: 'LIVE', reason: null, revision: 1 });
    expect(await jobOf(live)).toMatchObject({ status: 'DONE' });
    expect(await requestOf(connecting)).toEqual({ ...expired, reason: 'JOIN_TIMEOUT' });
  });

  it('tries again later when a job fails, then gives up and says why', async () => {
    const id = await ask();
    await pass(id, 121);
    vi.spyOn(consultations, 'expire').mockRejectedValue(new Error('no luck'));
    for (let tries = 1; tries <= mostTries; tries++) {
      await worker.runDueJobs();
      const status = tries < mostTries ? 'WAITING' : 'FAILED';
      expect(await jobOf(id)).toEqual({ status, tries, reservation: null, last_error: 'no luck' });
      // Not again straight away.
      await worker.runDueJobs();
      expect(await jobOf(id)).toMatchObject({ tries });
      await pass(id, 2 ** tries);
    }
    await worker.runDueJobs();
    expect(await jobOf(id)).toMatchObject({ status: 'FAILED', tries: mostTries });
  });

  it('gives up on a job that stops the backend every time', async () => {
    const id = await ask();
    await pass(id, 121);
    for (let tries = 1; tries <= mostTries; tries++) {
      expect(await jobs.reserve()).toMatchObject({ tries });
      await pass(id, 30);
    }
    const expire = vi.spyOn(consultations, 'expire');
    await worker.runDueJobs();
    expect(expire).not.toHaveBeenCalled();
    expect(await jobOf(id)).toMatchObject({ status: 'FAILED', reservation: null });
  });

  it('looks by itself once started, and stops with the backend', async () => {
    const id = await ask();
    await pass(id, 121);
    worker.start();
    await expect.poll(() => requestOf(id), { timeout: 5000 }).toEqual(expired);
    const later = await ask();
    await pass(later, 121);
    await worker.beforeApplicationShutdown();
    const before = await jobOf(later);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(await jobOf(later)).toEqual(before);
  });
});
