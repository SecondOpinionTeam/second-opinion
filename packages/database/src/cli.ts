import { seed } from '../seeds/index.ts';
import { migrationSource } from './data-source.ts';
import { createMigration, loadMigrations, migrate, migrationStatus } from './migrations.ts';

async function run([command, ...args]: string[]) {
  if (command === 'create' && args.length === 1) {
    console.log(await createMigration(args[0]));
    return;
  }
  if (command === 'seed' && !args.length) {
    await seed(process.env.SEED_DATABASE_URL ?? '', process.env.NODE_ENV);
    console.log('Seeded synthetic shopper in fixtures.shoppers');
    return;
  }
  if (args.length || (command !== 'status' && command !== 'up' && command !== 'down')) {
    throw new Error('Expected create <PascalCaseName>, status, up, down or seed');
  }

  const source = migrationSource(process.env.MIGRATION_DATABASE_URL, await loadMigrations());
  await source.initialize();
  try {
    if (command !== 'status') await migrate(source, command);
    for (const row of await migrationStatus(source)) {
      console.log(row.applied ? 'applied' : 'pending', row.name);
    }
  } finally {
    await source.destroy();
  }
}

run(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Database command failed');
  process.exitCode = 1;
});
