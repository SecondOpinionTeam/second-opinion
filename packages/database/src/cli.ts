import { seed } from '../seeds/index.ts';
import { setAppLogin } from './app-account.ts';
import { type DataSource, migrationSource } from './data-source.ts';
import { createMigration, loadMigrations, migrate, migrationStatus } from './migrations.ts';
import {
  addTestPeople,
  createLocalAccount,
  localDatabase,
  setAdmin,
  testPeople,
} from './people.ts';
import { validateRollbackTarget } from './targets.ts';

async function withDatabase(url: string | undefined, action: (db: DataSource) => Promise<void>) {
  const db = await migrationSource(url, []).initialize();
  try {
    await action(db);
  } finally {
    await db.destroy();
  }
}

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
  if (command === 'admin' && args.length === 2 && (args[0] === 'add' || args[0] === 'remove')) {
    const [change, email] = args;
    const url = process.env.MIGRATION_DATABASE_URL;
    await withDatabase(url, (db) => setAdmin(db, email, change === 'add'));
    console.log(`${email} is ${change === 'add' ? 'now' : 'no longer'} an admin`);
    return;
  }
  if (command === 'login' && !args.length) {
    const { MIGRATION_DATABASE_URL, DATABASE_URL } = process.env;
    await withDatabase(MIGRATION_DATABASE_URL, (db) => setAppLogin(db, DATABASE_URL));
    console.log('The app can connect with the account in DATABASE_URL');
    return;
  }
  if (command === 'people' && !args.length) {
    await withDatabase(localDatabase, (db) => addTestPeople(db, createLocalAccount));
    for (const { email, name } of testPeople) console.log(`${name}: ${email}`);
    console.log(
      'Sign in with the code from http://localhost:54324. New people wait a minute first.',
    );
    return;
  }
  if (args.length || (command !== 'status' && command !== 'up' && command !== 'down')) {
    throw new Error(
      'Expected create <PascalCaseName>, status, up, down, login, seed, people or admin add|remove <email>',
    );
  }

  const url = process.env.MIGRATION_DATABASE_URL;
  // Reject an unsafe rollback before importing migrations or opening a connection.
  if (command === 'down') validateRollbackTarget(url, process.env.NODE_ENV);
  const source = migrationSource(url, await loadMigrations());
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
