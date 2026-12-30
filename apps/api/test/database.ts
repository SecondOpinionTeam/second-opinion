// The throwaway database from compose.yaml, or the same one on GitHub. Never Supabase.
const host = process.env.GITHUB_ACTIONS === 'true' ? '127.0.0.1:55432' : 'migration-test:5432';

export const testDatabaseUrl = `postgresql://migration_test:disposable-test-only@${host}/migration_test`;
