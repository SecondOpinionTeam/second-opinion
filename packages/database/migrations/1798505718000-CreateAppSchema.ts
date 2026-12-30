import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAppSchema1798505718000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Fail if anything else already owns this schema.
    await runner.createSchema('app', false);
  }

  async down(runner: QueryRunner): Promise<void> {
    // Never cascade. Objects outside this history must block rollback.
    await runner.dropSchema('app', false, false);
  }
}
