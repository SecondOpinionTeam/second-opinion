import { readSettings } from './settings.js';

const DATABASE_URL = 'postgresql://someone:secret-password@localhost:5432/app';

describe('readSettings', () => {
  it('reads the settings and uses port 4000 by default', () => {
    expect(readSettings({ DATABASE_URL })).toEqual({ DATABASE_URL, PORT: 4000 });
    expect(readSettings({ DATABASE_URL, PORT: '4100' }).PORT).toBe(4100);
  });

  it.each([undefined, ''])('names a missing setting (%j)', (value) => {
    expect(() => readSettings({ DATABASE_URL: value })).toThrow('DATABASE_URL is missing');
  });

  it('names every wrong setting without printing its value', () => {
    const read = () => readSettings({ DATABASE_URL: 'mysql://me:secret-password@db', PORT: 'abc' });
    expect(read).toThrow('DATABASE_URL is not valid. PORT is not valid.');
    expect(read).not.toThrow('secret-password');
  });
});
