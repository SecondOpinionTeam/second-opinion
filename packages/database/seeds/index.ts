import { DataSource, Table } from 'typeorm';
import { validateSeedTarget } from '../src/targets.ts';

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
