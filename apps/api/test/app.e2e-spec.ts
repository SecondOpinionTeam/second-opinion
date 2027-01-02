import { randomUUID } from 'node:crypto';
import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import {
  consultationSchema,
  openConsultationSchema,
  pilotOffer,
} from '@second-opinion/contracts/consultations';
import { requestErrorSchema } from '@second-opinion/contracts/errors';
import { myApplicationSchema } from '@second-opinion/contracts/experts';
import { applicantListSchema, applicantSchema } from '@second-opinion/contracts/experts/admin';
import { DataSource } from '@second-opinion/database';
import request from 'supertest';
import { z } from 'zod';
import { appModule, requestsPerMinute } from '../src/app.module.js';
import { OnlyFor } from '../src/auth/role.guard.js';
import { Public } from '../src/auth/signed-in.guard.js';
import { appOptions, configure } from '../src/configure.js';
import { DatabaseModule } from '../src/database.module.js';
import { codeMessage, hookSecret, startAccounts, testCode } from './accounts.js';
import {
  appDatabaseUrl,
  createTestDatabase,
  openTestDatabase,
  testDatabaseUrl,
} from './database.js';
import { startMail } from './mail.js';

// Stands in for a feature, so the shared rules can be tested before the first real one exists.
@Controller('example')
@Public()
class ExampleController {
  constructor(private readonly database: DataSource) {}

  @Post()
  create(@Body({ schema: z.strictObject({ name: z.string() }) }) body: { name: string }) {
    return body;
  }

  @Get('database')
  query() {
    return this.database.query('SELECT 1 AS answer');
  }

  @Get('taken')
  taken() {
    throw new ConflictException({ code: 'OFFER_TAKEN' });
  }

  @Get('broken')
  broken() {
    throw new Error('private details');
  }
}

// Says nothing about who may use it, so it must be private.
@Controller('unmarked')
class UnmarkedController {
  @Get()
  read() {
    return 'private';
  }
}

@Controller('for-admins')
@OnlyFor('ADMIN')
class AdminController {
  @Get()
  read() {
    return 'admins';
  }
}

@Controller('for-experts')
class ExpertController {
  @Get()
  @OnlyFor('APPROVED_EXPERT')
  read() {
    return 'experts';
  }
}

const database = 'api_test';
// What a profile says about someone who is only a shopper.
const shopperRole = { isAdmin: false, expertStatus: null };

describe('backend', () => {
  let app: NestExpressApplication;
  let accounts: Awaited<ReturnType<typeof startAccounts>>;
  let mail: Awaited<ReturnType<typeof startMail>>;
  // Prepares and checks things the app's own account can't.
  let owner: DataSource;
  const query = (sql: string, values: unknown[] = []) => owner.query(sql, values);
  const server = () => request(app.getHttpServer());

  function expectError(response: request.Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(requestErrorSchema.parse(response.body)).toMatchObject({ status, code });
  }

  beforeAll(async () => {
    await createTestDatabase(database);
    owner = await openTestDatabase(database);
  });
  afterAll(() => owner.destroy());

  beforeEach(async () => {
    accounts = await startAccounts();
    mail = await startMail();
    const settings = {
      DATABASE_URL: appDatabaseUrl(database),
      SUPABASE_INTERNAL_URL: accounts.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
      CODE_LIMIT_SECRET: 'test-secret-of-at-least-32-characters',
      EMAIL_HOOK_SECRET: hookSecret,
      SMTP_URL: mail.url,
      EMAIL_FROM: 'Second Opinion <codes@example.test>',
      PORT: 4000,
    };
    const module = await Test.createTestingModule({
      imports: [appModule(settings)],
      controllers: [ExampleController, UnmarkedController, AdminController, ExpertController],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({
      ...appOptions,
      logger: false,
    });
    configure(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await Promise.all([accounts.stop(), mail.stop()]);
  });

  it('answers /health outside /v1 and without a limit', async () => {
    for (let i = 0; i <= requestsPerMinute; i++) {
      await server().get('/health').expect(200, { status: 'ok' });
    }
    expectError(await server().get('/v1/health'), 404, 'NOT_FOUND');
  });

  it('serves the offer only under /v1', async () => {
    await server().get('/v1/pilot-offer').expect(200, pilotOffer);
    await server().get('/pilot-offer').expect(404);
  });

  it('gives features a working database connection', async () => {
    await server()
      .get('/v1/example/database')
      .expect(200, [{ answer: 1 }]);
  });

  it('accepts good input and refuses bad input with 422', async () => {
    const send = (body: string) =>
      server().post('/v1/example').set('Content-Type', 'application/json').send(body);

    await send('{"name":"Ayesha"}').expect(201, { name: 'Ayesha' });
    for (const bad of [
      '{"name":7}',
      '{}',
      '{"name":"Ayesha","admin":true}',
      '{broken',
      JSON.stringify({ name: 'x'.repeat(200_000) }),
    ]) {
      expectError(await send(bad), 422, 'INVALID_INPUT');
    }
  });

  it('lets a feature choose its own code', async () => {
    expectError(await server().get('/v1/example/taken'), 409, 'OFFER_TAKEN');
  });

  it('hides the cause of an unexpected failure', async () => {
    const response = await server().get('/v1/example/broken');
    expectError(response, 500, 'INTERNAL_ERROR');
    expect(response.text).not.toContain('private details');
  });

  it('limits each visitor separately and says how long to wait', async () => {
    const ask = (visitor: string) =>
      server().get('/v1/pilot-offer').set('X-Forwarded-For', visitor);

    for (let i = 0; i < requestsPerMinute; i++) await ask('203.0.113.1').expect(200);
    const refused = await ask('203.0.113.1');
    expectError(refused, 429, 'TOO_MANY_REQUESTS');
    const wait = Number(refused.headers['retry-after']);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(60);

    await ask('203.0.113.2').expect(200);
    // Hosting adds the real address last, so one the visitor made up in front of it is ignored.
    await ask('198.51.100.7, 203.0.113.1').expect(429);
  });

  describe('sign-in', () => {
    const me = (token?: string) => {
      const call = server().get('/v1/me');
      return token ? call.set('Authorization', `Bearer ${token}`) : call;
    };
    const rename = (token: string, change: object) =>
      server().patch('/v1/me').set('Authorization', `Bearer ${token}`).send(change);

    it('keeps every route private unless it is marked public', async () => {
      expectError(await server().get('/v1/unmarked'), 401, 'UNAUTHENTICATED');
      const { token } = accounts.signIn('unmarked@example.test');
      await server().get('/v1/unmarked').set('Authorization', `Bearer ${token}`).expect(200);
    });

    it('refuses a missing, made-up or signed-out sign-in', async () => {
      expectError(await me(), 401, 'UNAUTHENTICATED');
      expectError(await me('made.up.token'), 401, 'UNAUTHENTICATED');
      expectError(await me('not a token'), 401, 'UNAUTHENTICATED');

      const { token } = accounts.signIn('leaving@example.test');
      await me(token).expect(200);
      accounts.signOut(token);
      expectError(await me(token), 401, 'UNAUTHENTICATED');
    });

    it('says the accounts service is down instead of blaming the person', async () => {
      const { token } = accounts.signIn('unlucky@example.test');
      await accounts.stop();
      expectError(await me(token), 503, 'ACCOUNTS_UNAVAILABLE');
    });

    it('creates one profile, even when many tabs ask at once', async () => {
      const first = accounts.signIn('tabs@example.test');
      const second = accounts.signIn('tabs@example.test');
      expect(second.id).toBe(first.id);
      const replies = await Promise.all(
        Array.from({ length: 10 }, (_, i) => me(i % 2 ? first.token : second.token)),
      );
      for (const reply of replies) {
        expect(reply.status).toBe(200);
        expect(reply.body).toEqual({ id: first.id, name: null, ...shopperRole });
      }
      const rows = await query('SELECT count(*)::int AS total FROM app.profiles WHERE id = $1', [
        first.id,
      ]);
      expect(rows).toEqual([{ total: 1 }]);
    });

    it('needs a new person to accept the terms, and remembers when they did', async () => {
      const { id, token } = accounts.signIn('new@example.test');
      expectError(await rename(token, { name: 'Sana' }), 422, 'TERMS_NOT_ACCEPTED');
      await me(token).expect(200, { id, name: null, ...shopperRole });

      const accepted = () =>
        query('SELECT terms_accepted_at AS at FROM app.profiles WHERE id = $1', [id]);
      await rename(token, { name: 'Sana', acceptsTerms: true }).expect(200, {
        id,
        name: 'Sana',
        ...shopperRole,
      });
      const first = await accepted();
      expect(first[0].at).toBeInstanceOf(Date);
      // Changing the name later keeps the first date.
      await rename(token, { name: 'Sana Ali', acceptsTerms: true }).expect(200);
      expect(await accepted()).toEqual(first);
    });

    it('records when a profile last changed, but not when it is only read', async () => {
      const { id, token } = accounts.signIn('dates@example.test');
      const dates = async () => {
        const [row] = await query('SELECT created_at, updated_at FROM app.profiles WHERE id = $1', [
          id,
        ]);
        return { created: row.created_at.getTime(), updated: row.updated_at.getTime() };
      };
      await me(token).expect(200);
      const start = await dates();
      expect(start.updated).toBe(start.created);

      await rename(token, { name: 'Zara', acceptsTerms: true }).expect(200);
      const changed = await dates();
      expect(changed.updated).toBeGreaterThan(start.updated);
      expect(changed.created).toBe(start.created);

      await me(token).expect(200);
      expect(await dates()).toEqual(changed);
    });

    describe('codes', () => {
      const ask = (email: string, kind?: string) => {
        const { body, headers } = codeMessage(email, kind);
        return server().post('/v1/hooks/send-email').set(headers).send(body);
      };
      const sends = async (email: string) => {
        await ask(email).expect(200, {});
        expect(mail.emails.at(-1)?.to).toBe(email);
        expect(mail.emails.at(-1)?.text).toContain(`Your code is ${testCode}`);
      };
      const refuses = async (email: string, http_code = 429, message = 'TOO_MANY_CODES') => {
        const before = mail.emails.length;
        await ask(email).expect(200, { error: { http_code, message } });
        expect(mail.emails).toHaveLength(before);
      };
      const waitOf = async (email: string): Promise<number> =>
        (await server().post('/v1/sign-in/codes/wait').send({ email }).expect(200)).body
          .waitSeconds;
      // Pretends every code so far was sent this many seconds earlier.
      const pass = (seconds: number) =>
        query(
          `UPDATE app.code_limits SET expires_at = expires_at - $1 * interval '1 second', sent_at =
               ARRAY(SELECT t - $1 * interval '1 second' FROM unnest(sent_at) t ORDER BY t)`,
          [seconds],
        );

      it('allows one a minute and three an hour for each email', async () => {
        expect(await waitOf('codes@example.test')).toBe(0);
        await sends('codes@example.test');
        await refuses(' Codes@Example.test');
        expect(await waitOf(' Codes@Example.test')).toBeGreaterThan(50);
        expect(await waitOf('codes@example.test')).toBeLessThanOrEqual(60);
        await sends('someone-else@example.test');

        await pass(61);
        expect(await waitOf('codes@example.test')).toBe(0);
        await sends('codes@example.test');
        await pass(61);
        await sends('codes@example.test');
        expect(await waitOf('codes@example.test')).toBeGreaterThan(3400);
        await pass(61);
        await refuses('codes@example.test');
        expect(await waitOf('codes@example.test')).toBeGreaterThan(3300);

        // An hour after the first of the three, one more is allowed.
        await pass(3600 - 3 * 61 + 1);
        await sends('codes@example.test');
      });

      it('treats new and known emails the same', async () => {
        for (const [email, kind] of [
          ['new-one@example.test', 'signup'],
          ['known-one@example.test', 'magiclink'],
        ]) {
          await ask(email, kind).expect(200, {});
          await ask(email, kind).expect(200, {
            error: { http_code: 429, message: 'TOO_MANY_CODES' },
          });
        }
      });

      it('starts again after signing in, only for that person', async () => {
        const reset = (token?: string) => {
          const call = server().delete('/v1/sign-in/codes');
          return token ? call.set('Authorization', `Bearer ${token}`) : call;
        };
        for (const email of ['often@example.test', 'other@example.test']) {
          for (let i = 0; i < 3; i++) {
            await sends(email);
            await pass(61);
          }
          await refuses(email);
        }
        expectError(await reset(), 401, 'UNAUTHENTICATED');
        const { token } = accounts.signIn('often@example.test');
        await reset(token).expect(200, { waitSeconds: 0 });
        await sends('often@example.test');
        await refuses('other@example.test');
      });

      it('keeps the minute after the last code when the count starts again', async () => {
        const email = 'quick@example.test';
        const { token } = accounts.signIn(email);
        await sends(email);
        await pass(20);
        await server()
          .delete('/v1/sign-in/codes')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        await refuses(email);
        expect(await waitOf(email)).toBeGreaterThan(30);
        expect(await waitOf(email)).toBeLessThanOrEqual(40);

        // Then there are three new ones. Being refused didn't use one up.
        await pass(61);
        for (let i = 0; i < 3; i++) {
          await sends(email);
          await pass(61);
        }
        await refuses(email);
      });

      it('sends only one when many ask at once', async () => {
        const replies = await Promise.all(
          Array.from({ length: 10 }, () => ask('at-once@example.test')),
        );
        expect(replies.filter(({ body }) => !body.error)).toHaveLength(1);
        expect(mail.emails).toHaveLength(1);
      });

      it('does not count a code that the email service refused', async () => {
        for (let i = 0; i < 4; i++) {
          await refuses('refused@example.test', 500, 'EMAIL_NOT_SENT');
          expect(await waitOf('refused@example.test')).toBe(0);
        }
      });

      it('works again after the email service was down', async () => {
        const port = Number(new URL(mail.url).port);
        await mail.stop();
        await ask('down@example.test').expect(200, {
          error: { http_code: 500, message: 'EMAIL_NOT_SENT' },
        });
        expect(await waitOf('down@example.test')).toBe(0);
        mail = await startMail(port);
        await sends('down@example.test');
      });

      it('counts a code that may have been sent, and keeps it valid', async () => {
        await sends('lost@example.test');
        expect(await waitOf('lost@example.test')).toBeGreaterThan(50);
      });

      it('sends nothing unless Supabase itself asks', async () => {
        const email = 'forged@example.test';
        const { body, headers } = codeMessage(email);
        const old = codeMessage(email, 'magiclink', new Date(Date.now() - 10 * 60_000));
        const changed = body.replace('forged@', 'victim@');
        for (const [text, given] of [
          [body, { 'Content-Type': 'application/json' }],
          [changed, headers],
          [body, { ...headers, 'webhook-signature': 'v1,bm90IHJlYWw=' }],
          [old.body, old.headers],
        ] as const) {
          const reply = await server().post('/v1/hooks/send-email').set(given).send(text);
          expectError(reply, 401, 'UNAUTHENTICATED');
        }
        expect(mail.emails).toHaveLength(0);
        expect(await waitOf(email)).toBe(0);
      });

      it('sends no other kind of email, without showing that the account exists', async () => {
        for (const kind of ['recovery', 'invite', 'email_change', 'reauthentication']) {
          await ask('other-kind@example.test', kind).expect(200, {});
        }
        expect(mail.emails).toHaveLength(0);
        expect(await waitOf('other-kind@example.test')).toBe(0);
      });

      it('never stores the email, and forgets old counts', async () => {
        const rows = () => query('SELECT * FROM app.code_limits');
        await sends('secret-person@example.test');
        expect(JSON.stringify(await rows())).not.toContain('secret-person');

        await query("UPDATE app.code_limits SET expires_at = now() - interval '1 second'");
        await sends('next@example.test');
        expect(await rows()).toHaveLength(1);
      });

      it('refuses something that is not an email', async () => {
        const reply = await server().post('/v1/sign-in/codes/wait').send({ email: 'not-one' });
        expectError(reply, 422, 'INVALID_INPUT');
      });
    });

    it("changes only the signed-in person's own name", async () => {
      const ayesha = accounts.signIn('ayesha@example.test');
      const bilal = accounts.signIn('bilal@example.test');
      await rename(ayesha.token, { name: ' Ayesha ', acceptsTerms: true }).expect(200, {
        id: ayesha.id,
        name: 'Ayesha',
        ...shopperRole,
      });
      await rename(bilal.token, { name: 'Bilal', acceptsTerms: true }).expect(200);
      await me(ayesha.token).expect(200, { id: ayesha.id, name: 'Ayesha', ...shopperRole });

      for (const bad of [{ name: 'Al' }, { name: 'x'.repeat(61) }, { name: 'Ali', id: bilal.id }]) {
        expectError(await rename(ayesha.token, bad), 422, 'INVALID_INPUT');
      }
      await me(bilal.token).expect(200, { id: bilal.id, name: 'Bilal', ...shopperRole });
    });
  });

  // Everything else in this file also runs with this account, so it can do all the app needs.
  describe("the app's database account", () => {
    it('is the only one the backend starts with', async () => {
      const start = (url: string) =>
        Test.createTestingModule({ imports: [DatabaseModule.register(url, [])] }).compile();
      const refusal = 'DATABASE_URL must use the account second_opinion_app, not migration_test.';
      await expect(start(testDatabaseUrl(database))).rejects.toThrow(refusal);
      // The name in front looks right here, but the one at the end is used.
      const hidden = `${appDatabaseUrl(database)}?user=migration_test&password=disposable-test-only`;
      await expect(start(hidden)).rejects.toThrow(refusal);
    });

    it('can not change tables, the list of migrations or the history of decisions', async () => {
      const asApp = app.get(DataSource);
      const [{ name, power }] = await asApp.query(`SELECT current_user AS name,
        rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication AS power
        FROM pg_roles WHERE rolname = current_user`);
      expect({ name, power }).toEqual({ name: 'second_opinion_app', power: false });
      for (const forbidden of [
        'CREATE TABLE app.mine (id int)',
        'CREATE TABLE public.mine (id int)',
        'CREATE SCHEMA mine',
        'ALTER TABLE app.profiles ADD COLUMN mine int',
        'DROP TABLE app.jobs',
        'TRUNCATE app.jobs',
        'DELETE FROM app.consultations',
        'SELECT * FROM app_migrations.migrations',
        'DELETE FROM app_migrations.migrations',
        "UPDATE app.expert_decisions SET reason = 'changed'",
        'DELETE FROM app.expert_decisions',
      ]) {
        await expect(asApp.query(forbidden), forbidden).rejects.toMatchObject({ code: '42501' });
      }
    });

    it('sees only the id and email of an account', async () => {
      const asApp = app.get(DataSource);
      const [account] = await asApp.query('SELECT * FROM app.accounts LIMIT 1');
      if (account) expect(Object.keys(account)).toEqual(['id', 'email']);
      for (const forbidden of ['SELECT id FROM auth.users', 'DELETE FROM app.accounts']) {
        await expect(asApp.query(forbidden), forbidden).rejects.toMatchObject({ code: '42501' });
      }
    });
  });

  describe('roles', () => {
    async function person(email: string) {
      const { id, token } = accounts.signIn(email);
      const send = (method: 'get' | 'patch', path: string) =>
        server()[method](`/v1/${path}`).set('Authorization', `Bearer ${token}`);
      await send('patch', 'me').send({ name: 'Ayesha', acceptsTerms: true }).expect(200);
      return {
        read: (path: string) => send('get', path),
        change: (body: object) => send('patch', 'me').send(body),
        // As the admin command and the approval of experts do it.
        become: (set: string) => query(`UPDATE app.profiles SET ${set} WHERE id = $1`, [id]),
      };
    }

    it('keeps admin routes for admins', async () => {
      expectError(await server().get('/v1/for-admins'), 401, 'UNAUTHENTICATED');
      const { read, become } = await person('future-admin@example.test');
      expectError(await read('for-admins'), 403, 'FORBIDDEN');
      await become("expert_status = 'APPROVED'");
      expectError(await read('for-admins'), 403, 'FORBIDDEN');
      await become('is_admin = true');
      await read('for-admins').expect(200);
      expect((await read('me')).body).toMatchObject({ isAdmin: true, expertStatus: 'APPROVED' });
      // The same sign-in loses it straight away.
      await become('is_admin = false');
      expectError(await read('for-admins'), 403, 'FORBIDDEN');
    });

    it('keeps expert routes for approved experts, not even for admins', async () => {
      const { read, become } = await person('future-expert@example.test');
      expectError(await read('for-experts'), 403, 'FORBIDDEN');
      await become("expert_status = 'APPROVED'");
      await read('for-experts').expect(200);
      for (const status of ['WAITING', 'REJECTED', 'SUSPENDED']) {
        await become(`expert_status = '${status}', is_admin = true`);
        expectError(await read('for-experts'), 403, 'FORBIDDEN');
      }
      await expect(become("expert_status = 'BOSS'")).rejects.toMatchObject({ code: '23514' });
    });

    it('lets nobody change their own role', async () => {
      const { read, change } = await person('climber@example.test');
      for (const role of [{ isAdmin: true }, { expertStatus: 'APPROVED' }, { is_admin: true }]) {
        expectError(await change({ name: 'Climber', ...role }), 422, 'INVALID_INPUT');
      }
      expect((await read('me')).body).toMatchObject({ name: 'Ayesha', ...shopperRole });
      expectError(await read('for-admins'), 403, 'FORBIDDEN');
    });
  });

  describe('expert applications', () => {
    const empty = {
      experience: null,
      skills: null,
      earnsFromShop: null,
      shopDetails: null,
      hours: [],
      phone: null,
    };
    const answers = {
      experience: 'FROM_4',
      skills: 'Used ThinkPads.\nBattery faults.',
      earnsFromShop: true,
      shopDetails: 'Repairs at a shop in Hafeez Centre',
      hours: ['MORNINGS', 'EVENINGS'],
      phone: '+923001234567',
    };
    const complete = { ...answers, acceptsTerms: true };
    let count = 0;

    async function applicant() {
      count += 1;
      const { id, token } = accounts.signIn(`applicant-${count}@example.test`);
      const call = (method: 'get' | 'put' | 'post' | 'patch', path = 'me/application') =>
        server()[method](`/v1/${path}`).set('Authorization', `Bearer ${token}`);
      await call('patch', 'me').send({ name: 'Bilal', acceptsTerms: true }).expect(200);
      return {
        id,
        read: async () => myApplicationSchema.parse((await call('get').expect(200)).body),
        save: (body: object) => call('put').send(body),
        send: (body: object = complete) => call('post').send(body),
        // Skips the admin, whose part is tested further down.
        decide: async (status: string, feedback: string | null = null) => {
          await query('UPDATE app.profiles SET expert_status = $2 WHERE id = $1', [id, status]);
          await query('UPDATE app.expert_applications SET feedback = $2 WHERE person_id = $1', [
            id,
            feedback,
          ]);
        },
      };
    }

    it('keeps a draft until it is sent', async () => {
      const { read, save, send } = await applicant();
      const nothing = { status: null, feedback: null, sentAt: null };
      expect(await read()).toEqual({ ...nothing, answers: empty });
      const half = { ...empty, skills: 'Used ThinkPads' };
      await save(half).expect(200);
      expect(await read()).toEqual({ ...nothing, answers: half });
      await save({ ...answers, hours: [] }).expect(200);
      await send().expect(201);
      const sent = await read();
      expect(sent).toMatchObject({ status: 'WAITING', feedback: null, answers });
      expect(sent.sentAt).not.toBeNull();
    });

    it('refuses to send anything incomplete', async () => {
      const { read, send } = await applicant();
      for (const wrong of [
        { ...complete, earnsFromShop: null },
        { ...complete, earnsFromShop: undefined },
        { ...complete, shopDetails: null },
        { ...complete, earnsFromShop: false },
        { ...complete, acceptsTerms: false },
        { ...complete, acceptsTerms: undefined },
        { ...complete, skills: ' ' },
        { ...complete, phone: null },
        { ...complete, phone: '042 35761234' },
        { ...complete, hours: [] },
        { ...complete, hours: ['MORNINGS', 'MORNINGS'] },
        { ...complete, experience: 'LOTS' },
        { ...complete, status: 'APPROVED' },
      ]) {
        expectError(await send(wrong), 422, 'INVALID_INPUT');
      }
      expect(await read()).toMatchObject({ status: null, answers: empty });
    });

    it('can only be changed before it is sent or after it is rejected', async () => {
      const { read, save, send, decide } = await applicant();
      const taps = await Promise.all([send(), send()]);
      expect(taps.map(({ status }) => status).sort()).toEqual([201, 409]);
      for (const status of ['WAITING', 'APPROVED', 'SUSPENDED']) {
        await decide(status, 'Private note');
        expectError(await save(empty), 409, 'APPLICATION_LOCKED');
        expectError(await send(), 409, 'APPLICATION_LOCKED');
        expect(await read()).toMatchObject({ status, feedback: null, answers });
      }

      await decide('REJECTED', 'Tell us which laptops you know.');
      expect(await read()).toMatchObject({
        status: 'REJECTED',
        feedback: 'Tell us which laptops you know.',
        answers,
      });
      await save({ ...answers, skills: null }).expect(200);
      expect(await read()).toMatchObject({
        status: 'REJECTED',
        feedback: 'Tell us which laptops you know.',
        sentAt: null,
      });
      await send({ ...complete, skills: 'Dells and HPs' }).expect(201);
      expect(await read()).toMatchObject({
        status: 'WAITING',
        feedback: null,
        answers: { ...answers, skills: 'Dells and HPs' },
      });
    });

    it('shows and changes only their own', async () => {
      const [first, second] = [await applicant(), await applicant()];
      await first.send().expect(201);
      expect(await second.read()).toMatchObject({ status: null, answers: empty });
      expectError(await second.save({ ...empty, personId: first.id }), 422, 'INVALID_INPUT');
      await second.save({ ...empty, skills: 'Macs' }).expect(200);
      expect(await first.read()).toMatchObject({ status: 'WAITING', answers });
      expectError(await server().get('/v1/me/application'), 401, 'UNAUTHENTICATED');
    });

    it('needs a finished profile', async () => {
      const { token } = accounts.signIn('unfinished-expert@example.test');
      const reply = await server()
        .get('/v1/me/application')
        .set('Authorization', `Bearer ${token}`);
      expectError(reply, 403, 'PROFILE_INCOMPLETE');
    });

    it('is also protected by the database itself', async () => {
      const { id, send } = await applicant();
      await send().expect(201);
      for (const wrong of [
        'terms_accepted_at = NULL',
        'earns_from_shop = NULL',
        'earns_from_shop = false',
        'shop_details = NULL',
        "hours = '{}'",
        "hours = '{NIGHTS}'",
      ]) {
        const change = query(`UPDATE app.expert_applications SET ${wrong} WHERE person_id = $1`, [
          id,
        ]);
        await expect(change).rejects.toMatchObject({ code: '23514' });
      }
    });
  });

  describe('decisions on experts', () => {
    const complete = {
      experience: 'FROM_1_TO_3',
      skills: 'Gaming laptops',
      earnsFromShop: false,
      shopDetails: null,
      hours: ['EVENINGS'],
      phone: '0300 1234567',
      acceptsTerms: true,
    };
    let count = 0;

    async function person(name: string, isAdmin = false) {
      count += 1;
      const email = `decision-${count}@example.test`;
      const { id, token } = accounts.signIn(email);
      await query('INSERT INTO auth.users (id, email) VALUES ($1, $2)', [id, email]);
      const call = (method: 'get' | 'post' | 'put' | 'patch', path: string) =>
        server()[method](`/v1/${path}`).set('Authorization', `Bearer ${token}`);
      await call('patch', 'me').send({ name, acceptsTerms: true }).expect(200);
      await query('UPDATE app.profiles SET is_admin = $2 WHERE id = $1', [id, isAdmin]);
      const read = async (expert: string) =>
        applicantSchema.parse((await call('get', `admin/applications/${expert}`).expect(200)).body);
      const post = (expert: string, body: object) =>
        call('post', `admin/applications/${expert}/decision`).send(body);
      return {
        id,
        email,
        call,
        read,
        post,
        // Sends the application, or sends it again.
        apply: (change: object = {}) =>
          call('post', 'me/application')
            .send({ ...complete, ...change })
            .expect(201),
        // Decides on what they see right now.
        decide: async (expert: string, to: string, reason: string | null = null) => {
          const { status, sentAt, decisions } = await read(expert);
          const lastDecisionId = decisions[0]?.id ?? null;
          return post(expert, { from: status, to, sentAt, lastDecisionId, reason });
        },
      };
    }

    it('records every decision, and the expert route follows the latest one', async () => {
      const [admin, other] = [await person('Nadia', true), await person('Omar', true)];
      const expert = await person('Bilal');
      await expert.apply();
      const allowed = async () => (await expert.call('get', 'for-experts')).status;
      expect(await allowed()).toBe(403);

      expect((await admin.decide(expert.id, 'REJECTED', ' Which laptops? ')).status).toBe(201);
      expect(await allowed()).toBe(403);
      const mine = await expert.call('get', 'me/application');
      expect(mine.body).toMatchObject({ status: 'REJECTED', feedback: 'Which laptops?' });
      await expert.apply({ skills: 'Dells' });
      await admin.decide(expert.id, 'APPROVED');
      expect(await allowed()).toBe(200);
      await other.decide(expert.id, 'SUSPENDED', 'Promoted a shop');
      expect(await allowed()).toBe(403);
      // The reason for a suspension is only for admins.
      const suspended = await expert.call('get', 'me/application');
      expect(suspended.body).toMatchObject({ status: 'SUSPENDED', feedback: null });
      expect(suspended.text).not.toContain('Promoted');
      await admin.decide(expert.id, 'APPROVED');
      expect(await allowed()).toBe(200);

      const { decisions, answers, isOwn, email } = await admin.read(expert.id);
      expect(email).toBe(expert.email);
      expect(isOwn).toBe(false);
      expect(answers).toMatchObject({ skills: 'Dells', phone: '+923001234567' });
      expect(decisions.map(({ id: _, at: __, ...decision }) => decision)).toEqual([
        { from: 'SUSPENDED', to: 'APPROVED', reason: null, by: 'Nadia' },
        { from: 'APPROVED', to: 'SUSPENDED', reason: 'Promoted a shop', by: 'Omar' },
        { from: 'WAITING', to: 'APPROVED', reason: null, by: 'Nadia' },
        { from: 'WAITING', to: 'REJECTED', reason: 'Which laptops?', by: 'Nadia' },
      ]);
    });

    it('keeps one decision when two admins decide at once', async () => {
      const [admin, other] = [await person('Nadia', true), await person('Omar', true)];
      const expert = await person('Bilal');
      await expert.apply();
      const { sentAt } = await admin.read(expert.id);
      const seen = { from: 'WAITING', sentAt, lastDecisionId: null };
      const replies = await Promise.all([
        admin.post(expert.id, { ...seen, to: 'APPROVED', reason: null }),
        other.post(expert.id, { ...seen, to: 'REJECTED', reason: 'No' }),
      ]);
      expect(replies.map(({ status }) => status).sort()).toEqual([201, 409]);
      const late = replies.find(({ status }) => status === 409);
      expect(late?.body.code).toBe('ALREADY_DECIDED');
      const { decisions, status } = await admin.read(expert.id);
      expect(decisions).toHaveLength(1);
      expect(decisions[0].to).toBe(status);
    });

    it('refuses a decision on answers the admin has not seen', async () => {
      const [admin, other] = [await person('Nadia', true), await person('Omar', true)];
      const expert = await person('Bilal');
      await expert.apply();
      const { sentAt } = await admin.read(expert.id);
      await other.decide(expert.id, 'REJECTED', 'Say more');
      // While it is being changed, admins don't see it.
      const { acceptsTerms: _, ...draft } = complete;
      await expert.call('put', 'me/application').send(draft).expect(200);
      expect(await admin.read(expert.id)).toMatchObject({ sentAt: null, answers: null });
      await expert.apply({ skills: 'Something else' });
      const old = { from: 'WAITING', to: 'APPROVED', sentAt, lastDecisionId: null, reason: null };
      expectError(await admin.post(expert.id, old), 409, 'ALREADY_DECIDED');
    });

    it('refuses an old screen, even when the status is the same again', async () => {
      const [admin, other] = [await person('Nadia', true), await person('Omar', true)];
      const expert = await person('Bilal');
      await expert.apply();
      await admin.decide(expert.id, 'APPROVED');
      await admin.decide(expert.id, 'SUSPENDED', 'First reason');
      const seen = await other.read(expert.id);
      await admin.decide(expert.id, 'APPROVED');
      await admin.decide(expert.id, 'SUSPENDED', 'A new, more serious reason');

      const bringBack = {
        from: 'SUSPENDED',
        to: 'APPROVED',
        sentAt: seen.sentAt,
        lastDecisionId: seen.decisions[0].id,
        reason: null,
      };
      expectError(await other.post(expert.id, bringBack), 409, 'ALREADY_DECIDED');
      const now = await other.read(expert.id);
      expect(now.status).toBe('SUSPENDED');
      expect(now.decisions).toHaveLength(4);
      // After seeing the new reason, they may still decide.
      expect((await other.decide(expert.id, 'APPROVED')).status).toBe(201);
    });

    it('refuses everyone but admins, and nobody decides about themselves', async () => {
      const admin = await person('Nadia', true);
      await admin.apply();
      const { sentAt, isOwn } = await admin.read(admin.id);
      expect(isOwn).toBe(true);
      const approve = {
        from: 'WAITING',
        to: 'APPROVED',
        sentAt,
        lastDecisionId: null,
        reason: null,
      };
      expectError(await admin.post(admin.id, approve), 403, 'OWN_APPLICATION');

      const expert = await person('Bilal');
      await expert.apply();
      await admin.decide(expert.id, 'APPROVED');
      expectError(await expert.call('get', 'admin/applications'), 403, 'FORBIDDEN');
      const about = `admin/applications/${admin.id}`;
      expectError(await expert.call('get', about), 403, 'FORBIDDEN');
      expectError(await expert.post(admin.id, approve), 403, 'FORBIDDEN');
      expectError(await server().get('/v1/admin/applications'), 401, 'UNAUTHENTICATED');
      expect((await admin.read(admin.id)).status).toBe('WAITING');
    });

    it('refuses a missing reason, a skipped step and unknown people', async () => {
      const admin = await person('Nadia', true);
      const expert = await person('Bilal');
      const wait = { from: 'WAITING', sentAt: null, lastDecisionId: null, reason: null };
      expectError(await admin.post(expert.id, { ...wait, to: 'APPROVED' }), 404, 'NOT_FOUND');
      expectError(await admin.post(randomUUID(), { ...wait, to: 'APPROVED' }), 404, 'NOT_FOUND');
      await expert.apply();
      for (const [to, reason] of [
        ['REJECTED', null],
        ['REJECTED', ' '],
        ['REJECTED', 'a'.repeat(501)],
        ['APPROVED', 'Not needed'],
        ['SUSPENDED', 'Too early'],
        ['WAITING', null],
      ] as const) {
        expectError(await admin.decide(expert.id, to, reason), 422, 'INVALID_INPUT');
      }
      expect(await admin.read(expert.id)).toMatchObject({ status: 'WAITING', decisions: [] });
      const insert = `INSERT INTO app.expert_decisions
        (expert_id, admin_id, status_before, status_after, reason) VALUES ($1, $2, $3, $4, $5)`;
      for (const wrong of [
        [expert.id, expert.id, 'WAITING', 'APPROVED', null],
        [expert.id, admin.id, 'WAITING', 'REJECTED', null],
        [expert.id, admin.id, 'REJECTED', 'APPROVED', null],
      ]) {
        await expect(query(insert, wrong)).rejects.toMatchObject({ code: '23514' });
      }
    });

    it('lists who waits the longest first, then the latest decisions', async () => {
      await query('UPDATE app.profiles SET expert_status = NULL');
      const admin = await person('Nadia', true);
      const people = [await person('First'), await person('Second'), await person('Third')];
      const late = await person('Late');
      for (const { apply } of [...people, late]) await apply();
      await admin.decide(people[0].id, 'APPROVED');
      await admin.decide(people[1].id, 'REJECTED', 'No');
      const reply = await admin.call('get', 'admin/applications').expect(200);
      expect(reply.headers['cache-control']).toBe('no-store');
      const { applicants } = applicantListSchema.parse(reply.body);
      expect(applicants.map(({ name, status }) => [name, status])).toEqual([
        ['Third', 'WAITING'],
        ['Late', 'WAITING'],
        ['Second', 'REJECTED'],
        ['First', 'APPROVED'],
      ]);
      expect(applicants[0].lastDecision).toBeNull();
      expect(applicants[2].lastDecision?.by).toBe('Nadia');
    });
  });

  describe('consultation requests', () => {
    const question = {
      model: 'ThinkPad T480',
      offeredMinor: 7_800_000,
      purpose: 'STUDY',
      question: 'Is this a fair price?',
    };
    let count = 0;

    // Everyone here is new, so the tests don't disturb each other.
    async function shopper() {
      count += 1;
      const { id, token } = accounts.signIn(`shopper-${count}@example.test`);
      const auth = `Bearer ${token}`;
      await server()
        .patch('/v1/me')
        .set('Authorization', auth)
        .send({ name: 'Ayesha', acceptsTerms: true })
        .expect(200);
      return {
        id,
        send: (body: object = question, key: string = randomUUID()) =>
          server()
            .post('/v1/consultations')
            .set('Authorization', auth)
            .set('Idempotency-Key', key)
            .send(body),
        read: (consultation: string) =>
          server().get(`/v1/consultations/${consultation}`).set('Authorization', auth),
        open: async () => {
          const reply = await server()
            .get('/v1/consultations/open')
            .set('Authorization', auth)
            .expect(200);
          return openConsultationSchema.parse(reply.body).consultation;
        },
      };
    }

    // Pretends the request was made this many seconds earlier.
    const pass = (id: string, seconds: number) =>
      query(
        `UPDATE app.consultations SET created_at = created_at - $2 * interval '1 second',
           connect_by = connect_by - $2 * interval '1 second' WHERE id = $1`,
        [id, seconds],
      );

    it('saves a request that costs nothing, and gives it back later', async () => {
      const ayesha = await shopper();
      expect(await ayesha.open()).toBeNull();
      const before = Date.now();
      const { body } = await ayesha.send().expect(201);

      // The shared rules also check that the deadline is two minutes after the start.
      expect(consultationSchema.parse(body)).toMatchObject({
        status: 'SEARCHING',
        revision: 1,
        pricing: pilotOffer,
      });
      expect(Math.abs(Date.parse(body.createdAt) - before)).toBeLessThan(5000);
      await ayesha.read(body.id).expect(200, body).expect('Cache-Control', 'no-store');
      expect(await ayesha.open()).toEqual(body);

      const [row] = await query('SELECT * FROM app.consultations WHERE id = $1', [body.id]);
      expect(row).toMatchObject({
        shopper_id: ayesha.id,
        expert_id: null,
        model: 'ThinkPad T480',
        offered_minor: 7_800_000,
        purpose: 'STUDY',
        other_purpose: null,
        question: 'Is this a fair price?',
      });
    });

    it('returns the first request when the same one is sent again', async () => {
      const { send } = await shopper();
      const key = randomUUID();
      const replies = await Promise.all(Array.from({ length: 5 }, () => send(question, key)));
      for (const reply of replies) {
        expect(reply.status).toBe(201);
        expect(reply.body).toEqual(replies[0].body);
      }
      // The same details written differently are still the same.
      await send({ ...question, model: ' ThinkPad T480 ' }, key).expect(201, replies[0].body);
    });

    it('refuses a used key with different details', async () => {
      const { send } = await shopper();
      const key = randomUUID();
      await send(question, key).expect(201);
      const { offeredMinor: _, ...noPrice } = question;
      for (const other of [{ ...question, question: 'Is the battery fine?' }, noPrice]) {
        expectError(await send(other, key), 409, 'KEY_REUSED');
      }
      // Keys belong to one person, so someone else may use the same one.
      await (await shopper()).send(question, key).expect(201);
    });

    it('allows one open request, even when several arrive at the same moment', async () => {
      const { send } = await shopper();
      const replies = await Promise.all(Array.from({ length: 6 }, () => send()));
      expect(replies.filter((reply) => reply.status === 201)).toHaveLength(1);
      for (const reply of replies.filter(({ status }) => status !== 201)) {
        expectError(reply, 409, 'REQUEST_ALREADY_OPEN');
      }
    });

    it('closes a request after two minutes, so the shopper can ask again', async () => {
      const { send, read, open } = await shopper();
      const key = randomUUID();
      const { body } = await send(question, key).expect(201);
      await pass(body.id, 110);
      expect((await open())?.status).toBe('SEARCHING');
      await pass(body.id, 10);
      expect(await open()).toBeNull();

      const closed = consultationSchema.parse((await read(body.id).expect(200)).body);
      expect(closed).toMatchObject({ status: 'EXPIRED', reason: 'MATCH_TIMEOUT', revision: 2 });
      // Sending the old one again shows how it ended, and doesn't start a new one.
      await send(question, key).expect(201, closed);

      const next = await send().expect(201);
      await pass(next.body.id, 120);
      // Asking again works without looking at the old one first.
      await send().expect(201);
    });

    it('never lets a shopper set the price, the times or the status', async () => {
      const { send, open } = await shopper();
      for (const extra of [
        { pricing: { ...pilotOffer, dueMinor: 1 } },
        { dueMinor: 0 },
        { connectBy: '2030-01-01T00:00:00Z' },
        { status: 'LIVE' },
        { shopperId: randomUUID() },
        { otherPurpose: 'Not for STUDY' },
      ]) {
        expectError(await send({ ...question, ...extra }), 422, 'INVALID_INPUT');
      }
      expectError(await send(question, 'not-a-key'), 422, 'INVALID_INPUT');
      expect(await open()).toBeNull();
    });

    it("hides someone else's request", async () => {
      const { body } = await (await shopper()).send().expect(201);
      const stranger = await shopper();
      expectError(await stranger.read(body.id), 404, 'NOT_FOUND');
      expectError(await stranger.read(randomUUID()), 404, 'NOT_FOUND');
      expectError(await stranger.read('not-an-id'), 422, 'INVALID_INPUT');
      expect(await stranger.open()).toBeNull();
      const signedOut = await server().get(`/v1/consultations/${body.id}`);
      expectError(signedOut, 401, 'UNAUTHENTICATED');
    });

    it('needs a finished profile', async () => {
      const { token } = accounts.signIn('unfinished@example.test');
      const send = () =>
        server()
          .post('/v1/consultations')
          .set('Authorization', `Bearer ${token}`)
          .set('Idempotency-Key', randomUUID())
          .send(question);
      expectError(await send(), 403, 'PROFILE_INCOMPLETE');
      await server().get('/v1/me').set('Authorization', `Bearer ${token}`).expect(200);
      expectError(await send(), 403, 'PROFILE_INCOMPLETE');
    });

    it('is also protected by the database itself', async () => {
      const [first, second, expert] = [await shopper(), await shopper(), await shopper()];
      const one = (await first.send().expect(201)).body.id;
      const two = (await second.send().expect(201)).body.id;
      const change = (id: string, set: string) =>
        query(`UPDATE app.consultations SET ${set} WHERE id = $1`, [id]);

      const assign = `status = 'CONNECTING', expert_id = '${expert.id}'`;
      await change(one, assign);
      await expect(change(two, assign)).rejects.toMatchObject({
        constraint: 'consultations_one_active_per_expert',
      });
      const copy = `INSERT INTO app.consultations
          (shopper_id, request_key, model, purpose, question, pricing)
        SELECT shopper_id, gen_random_uuid(), model, purpose, question, pricing
        FROM app.consultations WHERE id = $1`;
      await expect(query(copy, [one])).rejects.toMatchObject({
        constraint: 'consultations_one_open_per_shopper',
      });
      for (const wrong of [
        `pricing = pricing || '{"dueMinor": 100}'`,
        `connect_by = connect_by + interval '1 minute'`,
        `status = 'EXPIRED'`,
        `status = 'CONNECTING'`,
        `status = 'CONNECTING', expert_id = shopper_id`,
      ]) {
        await expect(change(two, wrong)).rejects.toMatchObject({ code: '23514' });
      }
    });
  });
});
