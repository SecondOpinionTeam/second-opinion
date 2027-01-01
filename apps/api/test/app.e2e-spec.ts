import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { pilotOffer } from '@second-opinion/contracts/consultations';
import { requestErrorSchema } from '@second-opinion/contracts/errors';
import { DataSource } from '@second-opinion/database';
import request from 'supertest';
import { z } from 'zod';
import { appModule, requestsPerMinute } from '../src/app.module.js';
import { configure } from '../src/configure.js';
import { testDatabaseUrl } from './database.js';

// Stands in for a feature, so the shared rules can be tested before the first real one exists.
@Controller('example')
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

describe('backend', () => {
  let app: NestExpressApplication;
  const server = () => request(app.getHttpServer());

  function expectError(response: request.Response, status: number, code: string) {
    expect(response.status).toBe(status);
    expect(requestErrorSchema.parse(response.body)).toMatchObject({ status, code });
  }

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      imports: [appModule({ DATABASE_URL: testDatabaseUrl, PORT: 4000 })],
      controllers: [ExampleController],
    }).compile();
    app = module.createNestApplication<NestExpressApplication>({ logger: false });
    configure(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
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
});
