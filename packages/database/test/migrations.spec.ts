import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { validateSeedTarget } from '../seeds/index.ts';
import { applicationSource, migrationSource } from '../src/data-source.ts';
import { createMigration, loadMigrations } from '../src/migrations.ts';

describe('migration files', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'pilot-db-'));
    await writeFile(join(dir, 'package.json'), '{"type":"module"}');
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('generates a timestamped class with typed up and down, without overwriting', async () => {
    const stamp = 1798505718001;
    const path = await createMigration('CreateExpertApplications', dir, stamp);
    expect(path).toBe(join(dir, '1798505718001-CreateExpertApplications.ts'));
    const contents = await readFile(path, 'utf8');
    expect(contents).toContain('class CreateExpertApplications1798505718001');
    expect(contents).toContain('up(');
    expect(contents).toContain('down(');
    await expect(createMigration('OtherChange', dir, stamp)).rejects.toThrow(/timestamp/i);
    expect(await readFile(path, 'utf8')).toBe(contents);
  });

  it.each(['', '../Out', 'not-called', '999Invalid', 'has spaces'])(
    'refuses bad names %j',
    async (name) => {
      await expect(createMigration(name, dir)).rejects.toThrow(/PascalCase/);
    },
  );

  it('refuses ambiguous timestamps before importing anything', async () => {
    for (const name of ['First', 'Second']) {
      await writeFile(join(dir, `1798505718001-${name}.js`), '');
    }
    await expect(loadMigrations(dir, '.js')).rejects.toThrow(/duplicate timestamp/i);
  });

  it.each([
    ['no-timestamp.js', '', /filename/i],
    ['1798505718001-Create.js', 'export class Different {}', /Create1798505718001/],
    ['1798505718001-Create.js', 'export class Create1798505718001 {up(){}}', /down/],
    ['1798505718001-Create.js', 'export class Create1798505718001 {down(){}}', /up/],
  ] as const)('rejects malformed migrations in %s', async (name, source, pattern) => {
    await writeFile(join(dir, name), source);
    await expect(loadMigrations(dir, '.js')).rejects.toThrow(pattern);
  });

  it('discovers only the selected build format in chronological order', async () => {
    for (const stamp of [1798505718002, 1798505718001]) {
      await writeFile(
        join(dir, `${stamp}-Create.js`),
        `export class Create${stamp} {up(){} down(){}}`,
      );
    }
    await writeFile(join(dir, 'invalid.ts'), 'throw Error()');
    expect((await loadMigrations(dir, '.js')).map((c) => c.name)).toEqual([
      'Create1798505718001',
      'Create1798505718002',
    ]);
  });
});

it('separates app and migration connections and never auto-syncs', () => {
  const app = applicationSource('postgres://runtime@localhost/test');
  const migrations = migrationSource('postgres://migrator@localhost/test', []);
  expect(app.options).toMatchObject({ schema: 'app', synchronize: false, migrationsRun: false });
  expect(migrations.options).toMatchObject({
    schema: 'app_migrations',
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'each',
  });
  expect(() => applicationSource('')).toThrow('DATABASE_URL');
  expect(() => migrationSource('', [])).toThrow('MIGRATION_DATABASE_URL');
});

describe('synthetic seed guard', () => {
  const local = 'postgresql://migration_test@migration-test:5432/migration_test';
  it('accepts only the dedicated local test database', () => {
    expect(() => validateSeedTarget(local, 'test')).not.toThrow();
    for (const [url, environment] of [
      [local, 'production'],
      [local, 'staging'],
      ['', 'test'],
      ['postgresql://migration_test@cloud.example/migration_test', 'test'],
      ['postgresql://postgres@localhost:54322/postgres', 'test'],
      [`${local}?host=cloud.example`, 'test'],
    ]) {
      expect(() => validateSeedTarget(url, environment)).toThrow();
    }
  });
});
