import 'reflect-metadata';
import {
  DataSource,
  type EntityManager,
  EntitySchema,
  In,
  LessThan,
  type MigrationInterface,
} from 'typeorm';

// Import these from here, so every package shares the same copy of TypeORM.
export { DataSource, type EntityManager, EntitySchema, In, LessThan };

export const appSchema = 'app';
export const historySchema = 'app_migrations';
// The running app's own account, created by the RestrictAppAccount migration.
export const appAccount = 'second_opinion_app';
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
export function applicationSource(
  url = process.env.DATABASE_URL,
  entities: EntitySchema[] = [],
): DataSource {
  if (!url?.trim()) throw new Error('DATABASE_URL is required for application access');
  return new DataSource({ ...shared, url, schema: appSchema, entities });
}

// A separate, private history survives the reversal of the first app migration.
export function migrationSource(url: string | undefined, migrations: MigrationClass[]): DataSource {
  if (!url?.trim()) throw new Error('MIGRATION_DATABASE_URL is required for migrations');
  return new DataSource({ ...shared, url, schema: historySchema, migrations });
}
