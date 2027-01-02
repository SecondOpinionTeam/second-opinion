import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import type { DataSource } from 'typeorm';

// The app has no way to do this. Whoever runs it needs the database password.
export async function setAdmin(database: DataSource, email: string, isAdmin: boolean) {
  const [changed] = await database.query(
    `UPDATE app.profiles SET is_admin = $2, updated_at = now()
     WHERE name IS NOT NULL AND id IN (SELECT id FROM auth.users WHERE email = $1)
     RETURNING id`,
    [email.trim().toLowerCase(), isAdmin],
  );
  if (!changed.length) {
    throw new Error('Nobody with that email has an account yet. They must create one first.');
  }
}

// Made-up people for local development, one for each role.
export const testPeople = [
  { email: 'shopper@example.test', name: 'Test Shopper', isAdmin: false, expertStatus: null },
  {
    email: 'waiting@example.test',
    name: 'Waiting Expert',
    isAdmin: false,
    expertStatus: 'WAITING',
  },
  { email: 'expert@example.test', name: 'Test Expert', isAdmin: false, expertStatus: 'APPROVED' },
  { email: 'admin@example.test', name: 'Test Admin', isAdmin: true, expertStatus: null },
];

// Safe to repeat. It puts everyone back in their own role, and the experts have applied.
export async function addTestPeople(
  database: DataSource,
  createAccount: (email: string) => Promise<void>,
) {
  const find = async (email: string): Promise<string | undefined> =>
    (await database.query('SELECT id FROM auth.users WHERE email = $1', [email]))[0]?.id;

  for (const { email, name, isAdmin, expertStatus } of testPeople) {
    if (!(await find(email))) await createAccount(email);
    await database.query(
      `INSERT INTO app.profiles AS p (id, name, terms_accepted_at, is_admin, expert_status)
       VALUES ($1, $2, now(), $3, $4)
       ON CONFLICT (id) DO UPDATE SET
         name = coalesce(p.name, excluded.name),
         terms_accepted_at = coalesce(p.terms_accepted_at, excluded.terms_accepted_at),
         is_admin = excluded.is_admin,
         expert_status = excluded.expert_status,
         updated_at = now()`,
      [await find(email), name, isAdmin, expertStatus],
    );
    if (!expertStatus) continue;
    await database.query(
      `INSERT INTO app.expert_applications AS a
         (person_id, experience, skills, earns_from_shop, shop_details, hours,
          phone, terms_accepted_at, sent_at)
       VALUES ($1, 'FROM_4', 'Used ThinkPads and Dells, battery and screen faults.', true,
         'Repairs at a made-up shop', '{AFTERNOONS,EVENINGS}',
         '+923000000000', now(), now())
       ON CONFLICT (person_id) DO UPDATE SET
         experience = excluded.experience,
         skills = excluded.skills,
         earns_from_shop = excluded.earns_from_shop,
         shop_details = excluded.shop_details,
         hours = excluded.hours,
         phone = excluded.phone,
         terms_accepted_at = excluded.terms_accepted_at,
         sent_at = excluded.sent_at,
         updated_at = now()`,
      [await find(email)],
    );
  }
}

// Always the local Supabase and never an address from a setting, so these people can't end up in
// a real database.
export const localDatabase = 'postgresql://postgres:postgres@host.docker.internal:54322/postgres';

// Creates the account the normal way, by asking for a sign-in code. The backend sends it, so it must
// be running.
export async function createLocalAccount(email: string) {
  const file = join(import.meta.dirname, '../../../.env');
  const settings = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  const response = await fetch('http://host.docker.internal:54321/auth/v1/otp', {
    method: 'POST',
    headers: {
      apikey: settings.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(
      `Local Supabase refused ${email} (${response.status}). Start "pnpm dev" first, and check the key in .env.`,
    );
  }
}
