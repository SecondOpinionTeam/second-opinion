import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateJobs1798708289000 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Work to do at a certain time. The key is unique, so the same work is never saved twice.
    // A reservation is set while a worker is busy with the job, and ends by itself if it crashes.
    await runner.query(`
      CREATE TABLE app.jobs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        key text NOT NULL UNIQUE,
        kind text NOT NULL,
        consultation_id uuid NOT NULL REFERENCES app.consultations (id),
        run_at timestamptz NOT NULL,
        status text NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'DONE', 'FAILED')),
        tries integer NOT NULL DEFAULT 0 CHECK (tries >= 0),
        reservation uuid,
        reserved_until timestamptz,
        last_error text,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now(),
        CHECK ((reservation IS NULL) = (reserved_until IS NULL)),
        CHECK (reservation IS NULL OR status = 'WAITING')
      )
    `);
    await runner.query(`CREATE INDEX jobs_due ON app.jobs (run_at) WHERE status = 'WAITING'`);
    // Requests that are already open need one too.
    await runner.query(`
      INSERT INTO app.jobs (key, kind, consultation_id, run_at)
      SELECT 'EXPIRE_REQUEST:' || id, 'EXPIRE_REQUEST', id, connect_by
      FROM app.consultations WHERE status IN ('SEARCHING', 'CONNECTING')
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP TABLE app.jobs');
  }
}
