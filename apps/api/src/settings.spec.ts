import { readSettings } from './settings.js';

const DATABASE_URL = 'postgresql://someone:secret-password@localhost:5432/app';

const others = {
  SUPABASE_INTERNAL_URL: 'http://accounts:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'public-key',
  CODE_LIMIT_SECRET: 'a-secret-of-at-least-32-characters',
  EMAIL_HOOK_SECRET: 'dGVzdC1zZWNyZXQtb2YtYXQtbGVhc3QtMzItYnl0ZXM=',
  SMTP_URL: 'smtp://localhost:2525',
  EMAIL_FROM: 'Second Opinion <codes@example.test>',
};

describe('readSettings', () => {
  it('reads the settings and uses port 4000 by default', () => {
    const settings = { DATABASE_URL, ...others };
    expect(readSettings(settings)).toEqual({ ...settings, PORT: 4000 });
    expect(readSettings({ ...settings, PORT: '4100' }).PORT).toBe(4100);
  });

  it.each([undefined, ''])('names a missing setting (%j)', (value) => {
    expect(() => readSettings({ ...others, DATABASE_URL: value })).toThrow(
      'DATABASE_URL is missing. See',
    );
  });

  it('names every wrong setting without printing its value', () => {
    const read = () =>
      readSettings({ ...others, DATABASE_URL: 'mysql://me:secret-password@db', PORT: 'abc' });
    expect(read).toThrow('DATABASE_URL is not valid. PORT is not valid.');
    expect(read).not.toThrow('secret-password');
  });
});
