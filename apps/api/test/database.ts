import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { DataSource } from '@second-opinion/database';

// The throwaway database service from compose.yaml, or the same one on GitHub. Never Supabase.
const host = process.env.GITHUB_ACTIONS === 'true' ? '127.0.0.1:55432' : 'migration-test:5432';
const service = `postgresql://migration_test:disposable-test-only@${host}`;

export function testDatabaseUrl(name: string) {
  return `${service}/${name}`;
}

// How the app itself connects: with the account that can't change tables.
export function appDatabaseUrl(name: string) {
  return `postgresql://second_opinion_app:disposable-test-only@${host}/${name}`;
}

// For tests that prepare or check something the app can't.
export function openTestDatabase(name: string) {
  return new DataSource({ type: 'postgres', url: testDatabaseUrl(name) }).initialize();
}

export async function queryTestDatabase(name: string, sql: string) {
  const database = await openTestDatabase(name);
  try {
    await database.query(sql);
  } finally {
    await database.destroy();
  }
}

// Makes an empty database with all our tables, replacing the one from the previous run.
export async function createTestDatabase(name: string) {
  await queryTestDatabase('migration_test', `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await queryTestDatabase('migration_test', `CREATE DATABASE ${name}`);
  // Supabase brings this table. Here it has only what we read.
  await queryTestDatabase(
    name,
    'CREATE SCHEMA auth; CREATE TABLE auth.users (id uuid PRIMARY KEY, email text)',
  );
  const cli = join(import.meta.dirname, '../../../packages/database/src/cli.ts');
  const run = (command: string, database: string) =>
    execFileSync(process.execPath, [cli, command], {
      env: {
        ...process.env,
        MIGRATION_DATABASE_URL: testDatabaseUrl(database),
        DATABASE_URL: appDatabaseUrl(name),
      },
    });
  run('up', name);
  // Through the shared database, where suites that run at the same time wait for each other.
  run('login', 'migration_test');
}

// The browser tests run this file on its own: node database.ts <name>
if (import.meta.main) await createTestDatabase(process.argv[2]);
