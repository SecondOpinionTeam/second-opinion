import type { DataSource } from 'typeorm';

// Created by the RestrictAppAccount migration.
export const appAccount = 'second_opinion_app';

// Lets the app connect with the name and password in DATABASE_URL. Repeat it to change the password.
export async function setAppLogin(database: DataSource, appUrl: string | undefined) {
  const url = URL.parse(appUrl ?? '');
  // Supabase's connection pooler wants the project's name after a dot.
  if (url?.username.split('.')[0] !== appAccount || !url.password) {
    throw new Error(`DATABASE_URL must use the account ${appAccount}, with a password`);
  }
  const password = decodeURIComponent(url.password);
  await database.transaction(async (manager) => {
    // The database refuses two changes to one account at the same moment, so they take turns.
    await manager.query("SELECT pg_advisory_xact_lock(hashtext('app login'))");
    const [{ sql }] = await manager.query(
      "SELECT format('ALTER ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) AS sql",
      [appAccount, password],
    );
    await manager.query(sql);
  });
}
