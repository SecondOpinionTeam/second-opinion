import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExpertDecisions1798729073000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // The history of who decided what. Rows are only ever added. The database itself refuses a
    // decision about yourself, one that skips a step, and a rejection or suspension without a reason.
    await runner.query(`
      CREATE TABLE app.expert_decisions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        expert_id uuid NOT NULL REFERENCES app.profiles (id),
        admin_id uuid NOT NULL REFERENCES app.profiles (id),
        status_before text NOT NULL,
        status_after text NOT NULL,
        reason text CHECK (char_length(reason) BETWEEN 1 AND 500),
        created_at timestamptz NOT NULL DEFAULT now(),
        CHECK (admin_id <> expert_id),
        CHECK ((status_before, status_after) IN (
          ('WAITING', 'APPROVED'),
          ('WAITING', 'REJECTED'),
          ('APPROVED', 'SUSPENDED'),
          ('SUSPENDED', 'APPROVED')
        )),
        CHECK ((reason IS NOT NULL) = (status_after IN ('REJECTED', 'SUSPENDED')))
      )
    `);
    await runner.query(`
      CREATE INDEX expert_decisions_by_expert ON app.expert_decisions (expert_id, created_at)
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.expert_decisions');
  }
}
