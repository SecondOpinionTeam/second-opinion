import 'reflect-metadata';
import { DataSource, type MigrationInterface } from 'typeorm';

// Import DataSource from here, so every package shares the same copy of TypeORM.
export { DataSource };

export const appSchema = 'app';
export const historySchema = 'app_migrations';
export type MigrationClass = new () => MigrationInterface;

const shared = {
  type: 'postgres',
  synchronize: false,
  migrationsRun: false,
  migrationsTransactionMode: 'each',
  installExtensions: false,
  connectTimeoutMS: 5000,
} as const;

// The runtime never loads migration files or falls back to the migration credential.
export function applicationSource(url = process.env.DATABASE_URL): DataSource {
  if (!url?.trim()) throw new Error('DATABASE_URL is required for application access');
  return new DataSource({ ...shared, url, schema: appSchema });
}

// A separate, private history survives the reversal of the first app migration.
export function migrationSource(url: string | undefined, migrations: MigrationClass[]): DataSource {
  if (!url?.trim()) throw new Error('MIGRATION_DATABASE_URL is required for migrations');
  return new DataSource({ ...shared, url, schema: historySchema, migrations });
}
