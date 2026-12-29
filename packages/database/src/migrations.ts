import { readdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { type DataSource, MigrationExecutor } from 'typeorm';
import { historySchema, type MigrationClass } from './data-source.ts';
import { validateRollbackTarget } from './targets.ts';

const directory = join(import.meta.dirname, '../migrations');
const extension = extname(import.meta.filename);
const className = /^[A-Z][A-Za-z0-9]*$/;

async function listFiles(dir: string, ext: string) {
  const files = await readdir(dir, { withFileTypes: true });
  const timestamps = new Set<string>();
  const entries = [];
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(ext) || file.name.endsWith('.d.ts')) continue;
    const name = file.name.slice(0, -ext.length);
    const match = /^([1-9]\d{12})-(.+)$/.exec(name);
    if (!match || !className.test(match[2])) {
      throw new Error(
        `Invalid migration filename ${file.name}. Expected <epochMilliseconds>-<PascalCase>${ext}`,
      );
    }
    const [, stamp, label] = match;
    if (timestamps.has(stamp)) throw new Error(`Duplicate timestamp ${stamp} in ${dir}`);
    timestamps.add(stamp);
    entries.push({ file: file.name, stamp, name: label + stamp });
  }
  return entries.sort((a, b) => Number(a.stamp) - Number(b.stamp));
}

// Source commands load only .ts. The compiled CLI reads only dist/migrations/*.js.
export async function loadMigrations(dir = directory, ext = extension): Promise<MigrationClass[]> {
  const migrations: MigrationClass[] = [];
  for (const { file, name } of await listFiles(dir, ext)) {
    const exports = await import(pathToFileURL(join(dir, file)).href);
    const migration = exports[name];
    if (typeof migration !== 'function' || migration.name !== name) {
      throw new Error(`${file} must export class ${name}`);
    }
    for (const method of ['up', 'down']) {
      if (typeof migration.prototype?.[method] !== 'function') {
        throw new Error(`${file} is missing ${method}()`);
      }
    }
    if ((new migration().name ?? name) !== name) {
      throw new Error(`${file} overrides its migration name`);
    }
    migrations.push(migration);
  }
  if (!migrations.length) throw new Error(`No ${ext} migrations found in ${dir}`);
  return migrations;
}

export async function createMigration(name: string, dir = directory, stamp = Date.now()) {
  if (!className.test(name)) {
    throw new Error('Supply a PascalCase name, e.g. CreateExpertApplications');
  }
  const files = await listFiles(dir, '.ts');
  if (Number(files.at(-1)?.stamp ?? 0) >= stamp) {
    throw new Error('A new timestamp must follow existing migrations');
  }
  const path = join(dir, `${stamp}-${name}.ts`);
  const source = `import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ${name}${stamp} implements MigrationInterface {
  async up(_runner: QueryRunner): Promise<void> {
    throw new Error('Implement up() for ${name}');
  }

  async down(_runner: QueryRunner): Promise<void> {
    throw new Error('Implement down() for ${name}');
  }
}
`;
  await writeFile(path, source, { flag: 'wx' });
  return path;
}

export async function migrationStatus(source: DataSource) {
  const history = await new MigrationExecutor(source).getExecutedMigrations();
  const names = source.migrations.map((m) => m.constructor.name);
  // TypeORM returns the most recently applied row first.
  for (const [i, row] of history.reverse().entries()) {
    if (row.name !== names[i] || row.name.slice(-13) !== String(row.timestamp)) {
      throw new Error(
        `Migration history diverged at ${row.name}. See "Concurrent migrations" in the README.`,
      );
    }
  }
  return names.map((name, index) => ({ name, applied: index < history.length }));
}

export async function migrate(source: DataSource, direction: 'up' | 'down') {
  // Also protect callers that use an existing connection instead of the CLI.
  if (direction === 'down') {
    const url = source.options.type === 'postgres' ? source.options.url : undefined;
    validateRollbackTarget(url, process.env.NODE_ENV);
  }
  const status = await migrationStatus(source);
  if (direction === 'down') {
    if (status.some((row) => row.applied)) await source.undoLastMigration();
    return;
  }
  // TypeORM requires the history schema before it can create its tracking table.
  const runner = source.createQueryRunner();
  try {
    await runner.createSchema(historySchema, true);
  } finally {
    await runner.release();
  }
  await source.runMigrations();
}
