type Setting = 'MIGRATION_DATABASE_URL' | 'SEED_DATABASE_URL';

// Neither an environment name nor a database name alone identifies a safe target.
function localTarget(setting: Setting, value: string | undefined, mode: string | undefined) {
  if (mode !== 'development' && mode !== 'test') {
    throw new Error(`${setting} requires NODE_ENV=development or test for this operation`);
  }
  if (!value?.trim()) throw new Error(`${setting} is required`);

  // Reject ambiguous paths and connection options. Never print the connection string.
  const url = URL.parse(value);
  if (url?.protocol !== 'postgresql:' || url.href !== value || url.search || url.hash) {
    throw new Error(
      `Invalid ${setting}. Use a postgresql:// URL without query parameters or fragments.`,
    );
  }
  return url;
}

function isTestService(url: URL) {
  return (
    url.username === 'migration_test' &&
    (url.host === 'migration-test:5432' || url.host === '127.0.0.1:55432')
  );
}

export function validateSeedTarget(value: string | undefined, mode: string | undefined) {
  const url = localTarget('SEED_DATABASE_URL', value, mode);
  if (!isTestService(url) || url.pathname !== '/migration_test') {
    throw new Error('SEED_DATABASE_URL must point to the disposable migration_test database');
  }
}

export function validateRollbackTarget(value: string | undefined, mode: string | undefined) {
  const url = localTarget('MIGRATION_DATABASE_URL', value, mode);
  const localSupabase =
    mode === 'development' &&
    url.host === 'host.docker.internal:54322' &&
    url.username === 'postgres' &&
    url.pathname === '/postgres';
  // The PostgreSQL suite creates a fresh test_<uuid> database for each case.
  const isolatedTest = mode === 'test' && /^\/test_[a-f0-9]{32}$/.test(url.pathname);
  if (
    localSupabase ||
    (isTestService(url) && (url.pathname === '/migration_test' || isolatedTest))
  ) {
    return;
  }
  throw new Error(
    'Rollback refused. MIGRATION_DATABASE_URL must target local Supabase or the isolated test service.',
  );
}
