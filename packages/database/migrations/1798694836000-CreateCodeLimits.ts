import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCodeLimits1798694836000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Counts recent sign-in codes. The id is a scrambled email, never the email itself.
    await runner.query(`
      CREATE TABLE app.code_limits (
        id text PRIMARY KEY,
        sent_at timestamptz[] NOT NULL DEFAULT '{}',
        expires_at timestamptz NOT NULL
      )
    `);
    await runner.query('CREATE INDEX code_limits_expires_at ON app.code_limits (expires_at)');
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.code_limits');
  }
}
