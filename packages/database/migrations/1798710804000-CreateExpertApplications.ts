import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateExpertApplications1798710804000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // One application per person. A draft may miss anything, so most columns can be empty, but an
    // application that was sent must be complete. Whether it was approved is in app.profiles.
    await runner.query(`
      CREATE TABLE app.expert_applications (
        person_id uuid PRIMARY KEY REFERENCES app.profiles (id),
        experience text CHECK (experience IN ('UNDER_1', 'FROM_1_TO_3', 'FROM_4')),
        skills text CHECK (char_length(skills) BETWEEN 1 AND 1000),
        earns_from_shop boolean,
        shop_details text CHECK (char_length(shop_details) BETWEEN 1 AND 200),
        hours text[] NOT NULL DEFAULT '{}'
          CHECK (hours <@ ARRAY['MORNINGS', 'AFTERNOONS', 'EVENINGS']),
        terms_accepted_at timestamptz,
        sent_at timestamptz,
        feedback text CHECK (char_length(feedback) BETWEEN 1 AND 500),
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK (shop_details IS NULL OR earns_from_shop IS TRUE),
        CHECK (sent_at IS NULL OR (
          experience IS NOT NULL
          AND skills IS NOT NULL
          AND earns_from_shop IS NOT NULL
          AND earns_from_shop = (shop_details IS NOT NULL)
          AND cardinality(hours) > 0
          AND terms_accepted_at IS NOT NULL
        ))
      )
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.expert_applications');
  }
}
