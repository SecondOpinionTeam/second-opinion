import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProfiles1798693185000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // The id is the person's account id, so each account can have only one profile.
    // The email stays in the accounts service. A new person gives a name and accepts the terms
    // together, so one is never there without the other.
    await runner.query(`
      CREATE TABLE app.profiles (
        id uuid PRIMARY KEY,
        name text CHECK (char_length(name) BETWEEN 3 AND 60),
        terms_accepted_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((name IS NULL) = (terms_accepted_at IS NULL))
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.profiles');
  }
}
