import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExpertPhone1798741900000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // How admins reach an expert. The backend requires it from everyone who applies. It can be empty
    // here because of drafts, and because of those who applied before we asked.
    await runner.query(`
      ALTER TABLE app.expert_applications
        ADD COLUMN phone text CHECK (phone ~ '^\\+923[0-9]{9}$')
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('ALTER TABLE app.expert_applications DROP COLUMN phone');
  }
}
