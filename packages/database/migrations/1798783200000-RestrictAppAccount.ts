import type { MigrationInterface, QueryRunner } from 'typeorm';

const account = 'second_opinion_app';

// What the app needs, and nothing more. Decisions on experts can never be changed or removed.
const tables = {
  profiles: 'SELECT, INSERT, UPDATE',
  code_limits: 'SELECT, INSERT, UPDATE, DELETE',
  consultations: 'SELECT, INSERT, UPDATE',
  jobs: 'SELECT, INSERT, UPDATE',
  expert_applications: 'SELECT, INSERT, UPDATE',
  expert_decisions: 'SELECT, INSERT',
};

// Gives the running app an account of its own, which can't change tables or the list of migrations.
// Every later migration that adds a table must also say here what the app may do with it.
export class RestrictAppAccount1798783200000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Accounts belong to the whole server, so another database there may already have made it. It
    // can't connect until "pnpm db:login" gives it a password.
    await runner.query(`
      DO $$ BEGIN
        CREATE ROLE ${account} NOLOGIN;
      EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL;
      END $$
    `);
    await runner.query(`GRANT USAGE ON SCHEMA app TO ${account}`);
    for (const [table, rights] of Object.entries(tables)) {
      await runner.query(`GRANT ${rights} ON app.${table} TO ${account}`);
    }
    // Supabase's auth.users also holds private sign-in data. Through this, the app sees only these
    // two columns.
    await runner.query('CREATE VIEW app.accounts AS SELECT id, email FROM auth.users');
    await runner.query(`GRANT SELECT ON app.accounts TO ${account}`);
  }

  // Keeps the account itself, because another database may use it. It can do nothing here.
  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP VIEW app.accounts');
    await runner.query(`REVOKE ALL ON ALL TABLES IN SCHEMA app FROM ${account}`);
    await runner.query(`REVOKE ALL ON SCHEMA app FROM ${account}`);
  }
}
