import { DataSource, Table } from 'typeorm';

// Test data is allowed only in the disposable container or its loopback CI service.
// Never inherit the application or migration credentials.
export function validateSeedTarget(value: string | undefined, mode: string | undefined) {
  if (!value || (mode !== 'test' && mode !== 'development')) {
    throw new Error(
      'Seeding requires a disposable SEED_DATABASE_URL and NODE_ENV=test or development',
    );
  }
  const url = new URL(value);
  const local = url.hostname === 'migration-test' && url.port === '5432';
  const ci = url.hostname === '127.0.0.1' && url.port === '55432';
  if (
    url.protocol !== 'postgresql:' ||
    (!local && !ci) ||
    url.search ||
    url.hash ||
    url.username !== 'migration_test' ||
    url.pathname !== '/migration_test'
  ) {
    throw new Error('Seeding is restricted to the isolated migration_test service');
  }
}

// Keep synthetic records in a separate schema until application entities exist.
export async function seed(url: string, mode: string | undefined) {
  validateSeedTarget(url, mode);
  const db = await new DataSource({ type: 'postgres', url, installExtensions: false }).initialize();
  try {
    await db.transaction(async (manager) => {
      const runner = manager.queryRunner;
      if (!runner) throw new Error('Seeding requires an active transaction');
      await runner.createSchema('fixtures', true);
      await runner.createTable(
        new Table({
          schema: 'fixtures',
          name: 'shoppers',
          columns: [
            { name: 'id', type: 'integer', isPrimary: true },
            { name: 'email', type: 'text', isUnique: true },
          ],
        }),
        true,
      );
      await manager
        .createQueryBuilder()
        .insert()
        .into('fixtures.shoppers')
        .values({ id: 1, email: 'shopper@example.test' })
        .orIgnore()
        .execute();
    });
  } finally {
    await db.destroy();
  }
}
