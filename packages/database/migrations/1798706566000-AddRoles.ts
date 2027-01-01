import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRoles1798706566000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Everyone can ask as a shopper. No expert status means the person never applied.
    await runner.query(`
      ALTER TABLE app.profiles
        ADD COLUMN is_admin boolean NOT NULL DEFAULT false,
        ADD COLUMN expert_status text
          CHECK (expert_status IN ('WAITING', 'APPROVED', 'REJECTED', 'SUSPENDED'))
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE app.profiles DROP COLUMN is_admin, DROP COLUMN expert_status');
  }
}
