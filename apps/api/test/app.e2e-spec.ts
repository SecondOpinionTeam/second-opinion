import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { pilotOffer } from '@second-opinion/contracts/consultations';
import { requestErrorSchema } from '@second-opinion/contracts/errors';
import { DataSource } from '@second-opinion/database';
import request from 'supertest';
import { z } from 'zod';
import { appModule, requestsPerMinute } from '../src/app.module.js';
import { Public } from '../src/auth/signed-in.guard.js';
import { configure } from '../src/configure.js';
import { startAccounts } from './accounts.js';
import { createTestDatabase, testDatabaseUrl } from './database.js';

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

const database = 'api_test';

describe('backend', () => {
  let app: NestExpressApplication;
  let accounts: Awaited<ReturnType<typeof startAccounts>>;
  const server = () => request(app.getHttpServer());

  function expectError(response: request.Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(requestErrorSchema.parse(response.body)).toMatchObject({ status, code });
  }

  beforeAll(async () => {
    await createTestDatabase(database);
  });

  beforeEach(async () => {
    accounts = await startAccounts();
    const settings = {
      DATABASE_URL: testDatabaseUrl(database),
      SUPABASE_INTERNAL_URL: accounts.url,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
      CODE_LIMIT_SECRET: 'test-secret-of-at-least-32-characters',
      PORT: 4000,
    };
    const module = await Test.createTestingModule({
      imports: [appModule(settings)],
      controllers: [ExampleController, UnmarkedController],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    configure(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await accounts.stop();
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
        expect(reply.body).toEqual({ id: first.id, name: null });
      }
      const rows = await app
        .get(DataSource)
        .query('SELECT count(*)::int AS total FROM app.profiles WHERE id = $1', [first.id]);
      expect(rows).toEqual([{ total: 1 }]);
    });

    it('needs a new person to accept the terms, and remembers when they did', async () => {
      const { id, token } = accounts.signIn('new@example.test');
      expectError(await rename(token, { name: 'Sana' }), 422, 'TERMS_NOT_ACCEPTED');
      await me(token).expect(200, { id, name: null });

      const accepted = () =>
        app
          .get(DataSource)
          .query('SELECT terms_accepted_at AS at FROM app.profiles WHERE id = $1', [id]);
      await rename(token, { name: 'Sana', acceptsTerms: true }).expect(200, { id, name: 'Sana' });
      const first = await accepted();
      expect(first[0].at).toBeInstanceOf(Date);
      // Changing the name later keeps the first date.
      await rename(token, { name: 'Sana Ali', acceptsTerms: true }).expect(200);
      expect(await accepted()).toEqual(first);
    });

    it('records when a profile last changed, but not when it is only read', async () => {
      const { id, token } = accounts.signIn('dates@example.test');
      const dates = async () => {
        const [row] = await app
          .get(DataSource)
          .query('SELECT created_at, updated_at FROM app.profiles WHERE id = $1', [id]);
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
      const ask = (email: string) => server().post('/v1/sign-in/codes').send({ email });
      // Pretends every code so far was sent this many seconds earlier.
      const pass = (seconds: number) =>
        app.get(DataSource).query(
          `UPDATE app.code_limits SET expires_at = expires_at - $1 * interval '1 second', sent_at =
               ARRAY(SELECT t - $1 * interval '1 second' FROM unnest(sent_at) t ORDER BY t)`,
          [seconds],
        );
      const waitOf = (response: request.Response) => Number(response.headers['retry-after']);

      it('allows one a minute and three an hour for each email', async () => {
        await ask('codes@example.test').expect(200, { waitSeconds: 60 });
        const soon = await ask(' Codes@Example.test');
        expectError(soon, 429, 'TOO_MANY_CODES');
        expect(waitOf(soon)).toBeGreaterThan(50);
        expect(waitOf(soon)).toBeLessThanOrEqual(60);
        await ask('someone-else@example.test').expect(200);

        await pass(61);
        await ask('codes@example.test').expect(200, { waitSeconds: 60 });
        await pass(61);
        const third = await ask('codes@example.test').expect(200);
        expect(third.body.waitSeconds).toBeGreaterThan(3400);
        await pass(61);
        const fourth = await ask('codes@example.test');
        expectError(fourth, 429, 'TOO_MANY_CODES');
        expect(waitOf(fourth)).toBeGreaterThan(3300);

        // An hour after the first of the three, one more is allowed.
        await pass(3600 - 3 * 61 + 1);
        await ask('codes@example.test').expect(200);
      });

      it('starts again after signing in, only for that person', async () => {
        const reset = (token?: string) => {
          const call = server().delete('/v1/sign-in/codes');
          return token ? call.set('Authorization', `Bearer ${token}`) : call;
        };
        for (const email of ['often@example.test', 'other@example.test']) {
          for (let i = 0; i < 3; i++) {
            await ask(email).expect(200);
            await pass(61);
          }
          expectError(await ask(email), 429, 'TOO_MANY_CODES');
        }
        expectError(await reset(), 401, 'UNAUTHENTICATED');
        await reset(accounts.signIn('often@example.test').token).expect(200);
        await ask('often@example.test').expect(200, { waitSeconds: 60 });
        expectError(await ask('other@example.test'), 429, 'TOO_MANY_CODES');
      });

      it('keeps the minute after the last code when the count starts again', async () => {
        const email = 'quick@example.test';
        const { token } = accounts.signIn(email);
        await ask(email).expect(200);
        await pass(20);
        await server()
          .delete('/v1/sign-in/codes')
          .set('Authorization', `Bearer ${token}`)
          .expect(200);
        const soon = await ask(email);
        expectError(soon, 429, 'TOO_MANY_CODES');
        expect(waitOf(soon)).toBeGreaterThan(30);
        expect(waitOf(soon)).toBeLessThanOrEqual(40);

        // Then there are three new ones. Being refused didn't use one up.
        for (let i = 0; i < 3; i++) {
          await pass(61);
          await ask(email).expect(200);
        }
        await pass(61);
        expectError(await ask(email), 429, 'TOO_MANY_CODES');
      });

      it('allows only one when many ask at once', async () => {
        const replies = await Promise.all(
          Array.from({ length: 10 }, () => ask('at-once@example.test')),
        );
        expect(replies.filter((reply) => reply.status === 200)).toHaveLength(1);
        expect(replies.filter((reply) => reply.status === 429)).toHaveLength(9);
      });

      it('never stores the email, and forgets old counts', async () => {
        const rows = () => app.get(DataSource).query('SELECT * FROM app.code_limits');
        await ask('secret-person@example.test').expect(200);
        expect(JSON.stringify(await rows())).not.toContain('secret-person');

        await app
          .get(DataSource)
          .query("UPDATE app.code_limits SET expires_at = now() - interval '1 second'");
        await ask('next@example.test').expect(200);
        expect(await rows()).toHaveLength(1);
      });

      it('refuses something that is not an email', async () => {
        expectError(await ask('not-an-email'), 422, 'INVALID_INPUT');
      });
    });

    it("changes only the signed-in person's own name", async () => {
      const ayesha = accounts.signIn('ayesha@example.test');
      const bilal = accounts.signIn('bilal@example.test');
      await rename(ayesha.token, { name: ' Ayesha ', acceptsTerms: true }).expect(200, {
        id: ayesha.id,
        name: 'Ayesha',
      });
      await rename(bilal.token, { name: 'Bilal', acceptsTerms: true }).expect(200);
      await me(ayesha.token).expect(200, { id: ayesha.id, name: 'Ayesha' });

      for (const bad of [{ name: 'Al' }, { name: 'x'.repeat(61) }, { name: 'Ali', id: bilal.id }]) {
        expectError(await rename(ayesha.token, bad), 422, 'INVALID_INPUT');
      }
      await me(bilal.token).expect(200, { id: bilal.id, name: 'Bilal' });
    });
  });
});
