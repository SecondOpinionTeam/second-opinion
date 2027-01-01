import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateConsultations1798701247000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // The database sets the times, and refuses any price above zero or a longer deadline.
    // The request key is made by the page, so sending the same request again can be recognised.
    await runner.query(`
      CREATE TABLE app.consultations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        shopper_id uuid NOT NULL REFERENCES app.profiles (id),
        expert_id uuid REFERENCES app.profiles (id),
        request_key uuid NOT NULL,
        model text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 100),
        offered_minor integer CHECK (offered_minor > 0),
        purpose text NOT NULL CHECK (purpose IN ('STUDY', 'WORK', 'GAMING', 'OTHER')),
        other_purpose text CHECK (char_length(other_purpose) BETWEEN 1 AND 100),
        question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 1000),
        pricing jsonb NOT NULL CHECK (pricing @> '{"dueMinor": 0}'),
        status text NOT NULL DEFAULT 'SEARCHING' CHECK (status IN (
          'SEARCHING', 'CONNECTING', 'LIVE',
          'COMPLETED', 'INTERRUPTED', 'CANCELLED', 'FAILED', 'EXPIRED'
        )),
        reason text,
        revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
        connect_by timestamptz NOT NULL DEFAULT now() + interval '2 minutes',
        started_at timestamptz,
        ends_at timestamptz,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        UNIQUE (shopper_id, request_key),
        CHECK (other_purpose IS NULL OR purpose = 'OTHER'),
        CHECK (connect_by - created_at = interval '2 minutes'),
        CHECK (expert_id <> shopper_id),
        CHECK (expert_id IS NOT NULL
          OR status NOT IN ('CONNECTING', 'LIVE', 'COMPLETED', 'INTERRUPTED')),
        CHECK ((reason IS NOT NULL) = (status IN ('CANCELLED', 'FAILED', 'EXPIRED'))),
        CHECK ((started_at IS NOT NULL) = (status IN ('LIVE', 'COMPLETED', 'INTERRUPTED'))),
        CHECK ((started_at IS NULL) = (ends_at IS NULL))
      )
    `);
    // A shopper has one open request at most, and an expert has one active consultation at most.
    await runner.query(`
      CREATE UNIQUE INDEX consultations_one_open_per_shopper ON app.consultations (shopper_id)
      WHERE status IN ('SEARCHING', 'CONNECTING', 'LIVE')
    `);
    await runner.query(`
      CREATE UNIQUE INDEX consultations_one_active_per_expert ON app.consultations (expert_id)
      WHERE status IN ('CONNECTING', 'LIVE')
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.consultations');
  }
}
