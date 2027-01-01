import { randomUUID } from 'node:crypto';
import {
  DataSource,
  MigrationExecutor,
  type MigrationInterface,
  type QueryRunner,
  Table,
} from 'typeorm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { setAppLogin } from '../src/app-account.ts';
import { applicationSource, type MigrationClass, migrationSource } from '../src/data-source.ts';
import { loadMigrations, migrate, migrationStatus } from '../src/migrations.ts';
import { addTestPeople, setAdmin, testPeople } from '../src/people.ts';

// This suite never reads DATABASE_URL, MIGRATION_DATABASE_URL or Supabase settings.
// Each run owns a new database, even if another test is running on the same service.
const host = process.env.GITHUB_ACTIONS === 'true' ? '127.0.0.1:55432' : 'migration-test:5432';
const baseUrl = `postgresql://migration_test:disposable-test-only@${host}/`;
const admin = new DataSource({
  type: 'postgres',
  url: `${baseUrl}migration_test`,
  installExtensions: false,
});
let database: string | undefined;

beforeAll(async () => {
  await admin.initialize();
});

afterAll(async () => {
  if (admin.isInitialized) await admin.destroy();
});

beforeEach(async () => {
  const name = `test_${randomUUID().replaceAll('-', '')}`;
  const runner = admin.createQueryRunner();
  try {
    await runner.createDatabase(name);
    database = name;
  } finally {
    await runner.release();
  }
});

afterEach(async () => {
  if (!database) return;
  const runner = admin.createQueryRunner();
  try {
    await runner.dropDatabase(database);
  } finally {
    database = undefined;
    await runner.release();
  }
});

async function withDatabase(
  migrations: MigrationClass[],
  check: (db: DataSource, runner: QueryRunner) => Promise<void>,
) {
  if (!database) throw new Error('Missing disposable test database');
  const db = await migrationSource(baseUrl + database, migrations).initialize();
  const runner = db.createQueryRunner();
  try {
    await addAccountsTable(runner);
    await check(db, runner);
  } finally {
    await runner.release();
    await db.destroy();
  }
}

function exampleTable(schema: string, name: string) {
  return new Table({
    schema,
    name,
    columns: [
      { name: 'id', type: 'integer', isPrimary: true },
      { name: 'email', type: 'text', isUnique: true },
    ],
  });
}

// Synthetic stand-in for the accounts that Supabase keeps. Our migrations read from it.
async function addAccountsTable(runner: QueryRunner) {
  await runner.createSchema('auth', true);
  await runner.query(`CREATE TABLE IF NOT EXISTS auth.users
    (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text UNIQUE)`);
}

// These classes are test-only and never discovered by the CLI.
class CreateUniqueShopper9000000000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(exampleTable('app', 'test_shoppers'));
  }
  async down(runner: QueryRunner) {
    await runner.dropTable('app.test_shoppers');
  }
}
class BrokenChange9000000000002 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.createTable(exampleTable('app', 'partial_change'));
    throw new Error('intentional migration failure');
  }
  async down(runner: QueryRunner) {
    await runner.dropTable('app.partial_change');
  }
}

it('reverses and reapplies the full history without touching auth', async () => {
  const files = await loadMigrations();
  const migrations = [...files, CreateUniqueShopper9000000000001];
  const names = migrations.map((m) => m.name);
  const marker = { id: 1, email: 'protected@example.test' };
  await withDatabase(migrations, async (db, runner) => {
    // Never connect to or alter a Supabase-managed database.
    const account = { ...marker, id: randomUUID() };
    await runner.manager.createQueryBuilder().insert().into('auth.users').values(account).execute();
    const assertAuthUnchanged = async () => {
      const rows = await runner.manager
        .createQueryBuilder()
        .select(['u.id AS id', 'u.email AS email'])
        .from('auth.users', 'u')
        .getRawMany();
      expect(rows).toEqual([account]);
    };
    const checkApplied = async () => {
      await migrate(db, 'up');
      expect(await migrationStatus(db)).toEqual(names.map((name) => ({ name, applied: true })));
      expect(await runner.hasTable('app_migrations.migrations')).toBe(true);
      const table = await runner.getTable('app.test_shoppers');
      expect(table?.primaryColumns.map((c) => c.name)).toEqual(['id']);
      expect(table?.uniques.map((c) => c.columnNames)).toContainEqual(['email']);
      await runner.manager
        .createQueryBuilder()
        .insert()
        .into('app.test_shoppers')
        .values(marker)
        .execute();
      await expect(
        runner.manager
          .createQueryBuilder()
          .insert()
          .into('app.test_shoppers')
          .values({ ...marker, id: 2 })
          .execute(),
      ).rejects.toMatchObject({ code: '23505' });
      await assertAuthUnchanged();
    };
    expect((await migrationStatus(db)).every((row) => !row.applied)).toBe(true);
    expect(await runner.hasSchema('app_migrations')).toBe(false);
    await checkApplied();
    await migrate(db, 'up');
    for (let remaining = names.length - 1; remaining >= 0; remaining--) {
      await migrate(db, 'down');
      const status = await migrationStatus(db);
      expect(status.filter((row) => row.applied).map((row) => row.name)).toEqual(
        names.slice(0, remaining),
      );
      expect(await runner.hasTable('app.test_shoppers')).toBe(false);
    }
    expect(await runner.hasSchema('app')).toBe(false);
    expect(await runner.hasTable('app_migrations.migrations')).toBe(true);
    await assertAuthUnchanged();
    await checkApplied();
  });
}, 30000);

it('rolls back only the failed migration and never records false success', async () => {
  const valid = [...(await loadMigrations()), CreateUniqueShopper9000000000001];
  await withDatabase([...valid, BrokenChange9000000000002], async (db, runner) => {
    await expect(migrate(db, 'up')).rejects.toThrow('intentional migration failure');
    expect(await runner.hasTable('app.partial_change')).toBe(false);
    expect(await runner.hasTable('app.test_shoppers')).toBe(true);
    const applied = await new MigrationExecutor(db).getExecutedMigrations();
    expect(applied.map((m) => m.name).reverse()).toEqual(valid.map((m) => m.name));
  });
});

it('refuses rollback with missing history or unmanaged app objects', async () => {
  const files = await loadMigrations();
  await withDatabase([...files, CreateUniqueShopper9000000000001], async (db, runner) => {
    await migrate(db, 'up');
    await withDatabase(files, async (stale) => {
      await expect(migrate(stale, 'down')).rejects.toThrow(/history diverged/i);
    });
    await migrate(db, 'down');
    for (let i = 1; i < files.length; i++) await migrate(db, 'down');
    await runner.createTable(exampleTable('app', 'unmanaged'));
    await expect(migrate(db, 'down')).rejects.toMatchObject({ code: '2BP01' });
    expect(await runner.hasTable('app.unmanaged')).toBe(true);
    expect((await migrationStatus(db))[0].applied).toBe(true);
  });
});

it('leaves the populated table and history intact when production rollback is refused', async () => {
  const files = [...(await loadMigrations()), CreateUniqueShopper9000000000001];
  await withDatabase(files, async (db, runner) => {
    await migrate(db, 'up');
    const before = await migrationStatus(db);
    const marker = { id: 1, email: 'keep@example.test' };
    await runner.manager
      .createQueryBuilder()
      .insert()
      .into('app.test_shoppers')
      .values(marker)
      .execute();

    vi.stubEnv('NODE_ENV', 'production');
    try {
      await expect(migrate(db, 'down')).rejects.toThrow(/NODE_ENV/);
    } finally {
      vi.unstubAllEnvs();
    }
    const rows = await runner.manager
      .createQueryBuilder()
      .select('*')
      .from('app.test_shoppers', 's')
      .getRawMany();
    expect(rows).toEqual([marker]);
    expect(await migrationStatus(db)).toEqual(before);
  });
});

it('stops on a late migration and accepts it after the unpublished change is retimestamped', async () => {
  class AddExample9000000000000 implements MigrationInterface {
    async up(runner: QueryRunner) {
      await runner.createTable(exampleTable('app', 'late_example'));
    }
    async down(runner: QueryRunner) {
      await runner.dropTable('app.late_example');
    }
  }
  class AddExample9000000000002 extends AddExample9000000000000 {}

  const files = await loadMigrations();
  const accepted = [...files, CreateUniqueShopper9000000000001];
  await withDatabase(accepted, async (db) => {
    await migrate(db, 'up');
  });
  const outOfOrder = [...files, AddExample9000000000000, CreateUniqueShopper9000000000001];
  await withDatabase(outOfOrder, async (db, runner) => {
    await expect(migrationStatus(db)).rejects.toThrow(/history diverged/i);
    await expect(migrate(db, 'up')).rejects.toThrow(/history diverged/i);
    await expect(migrate(db, 'down')).rejects.toThrow(/history diverged/i);
    expect(await runner.hasTable('app.test_shoppers')).toBe(true);
    expect(await runner.hasTable('app.late_example')).toBe(false);
  });
  await withDatabase([...accepted, AddExample9000000000002], async (db, runner) => {
    await migrate(db, 'up');
    expect(await runner.hasTable('app.late_example')).toBe(true);
    expect((await migrationStatus(db)).at(-1)).toEqual({
      name: AddExample9000000000002.name,
      applied: true,
    });
  });
});

it('makes admins by email and adds one test person for each role', async () => {
  await withDatabase(await loadMigrations(), async (db) => {
    await migrate(db, 'up');
    const created: string[] = [];
    const createAccount = async (email: string) => {
      created.push(email);
      await db.query('INSERT INTO auth.users (email) VALUES ($1)', [email]);
    };
    const people = () =>
      db.query(`SELECT u.email, p.name, p.is_admin AS "isAdmin", p.expert_status AS "expertStatus"
        FROM app.profiles p JOIN auth.users u USING (id) ORDER BY p.created_at`);

    await addTestPeople(db, createAccount);
    expect(await people()).toEqual(testPeople);

    await setAdmin(db, ' Shopper@Example.test ', true);
    await setAdmin(db, 'admin@example.test', false);
    expect((await people()).map((p: { isAdmin: boolean }) => p.isAdmin)).toEqual([
      true,
      false,
      false,
      false,
    ]);
    // Someone who never signed up, and someone who hasn't given a name yet.
    await createAccount('unfinished@example.test');
    await db.query(`INSERT INTO app.profiles (id)
      SELECT id FROM auth.users WHERE email = 'unfinished@example.test'`);
    for (const email of ['nobody@example.test', 'unfinished@example.test', '%']) {
      await expect(setAdmin(db, email, true)).rejects.toThrow(/must create one first/);
    }

    // Running it again puts everyone back, without a second account.
    await addTestPeople(db, createAccount);
    expect((await people()).slice(0, 4)).toEqual(testPeople);
    const [{ sent }] = await db.query(
      'SELECT count(sent_at)::int AS sent FROM app.expert_applications',
    );
    expect(sent).toBe(testPeople.filter(({ expertStatus }) => expertStatus).length);
    expect(created).toHaveLength(testPeople.length + 1);
  });
});

it('lets the app connect with its own account, which loses everything on rollback', async () => {
  const appUrl = `${baseUrl.replace('migration_test:', 'second_opinion_app:')}${database}`;
  const files = await loadMigrations();
  const readAsApp = async () => {
    const app = await applicationSource(appUrl).initialize();
    try {
      return await app.query('SELECT count(*)::int AS total FROM app.profiles');
    } finally {
      await app.destroy();
    }
  };
  await withDatabase(files, async (db) => {
    await migrate(db, 'up');
    // Changed through the shared database, where suites that run at once wait for each other.
    await setAppLogin(admin, appUrl);
    expect(await readAsApp()).toEqual([{ total: 0 }]);

    const at = files.findIndex(({ name }) => name.startsWith('RestrictAppAccount'));
    for (let i = files.length; i > at; i--) await migrate(db, 'down');
    await expect(readAsApp()).rejects.toMatchObject({ code: '42501' });
    await migrate(db, 'up');
    expect(await readAsApp()).toEqual([{ total: 0 }]);
  });
  for (const wrong of [undefined, '', baseUrl, appUrl.replace(':disposable-test-only', '')]) {
    await expect(setAppLogin(admin, wrong)).rejects.toThrow(/must use the account/);
  }
});
