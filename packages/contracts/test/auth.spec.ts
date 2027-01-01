import { expect, it } from 'vitest';
import { emailSchema, profileChangeSchema } from '../src/auth/index.ts';

it('accepts one name of 3 to 60 characters and trims it', () => {
  expect(profileChangeSchema.parse({ name: '  Ayesha Khan ' })).toEqual({ name: 'Ayesha Khan' });
  for (const name of ['Ali', 'عائشہ', 'x'.repeat(60)]) {
    expect(profileChangeSchema.safeParse({ name }).success).toBe(true);
  }
});

it.each([
  { name: '' },
  { name: '   ' },
  { name: ' Al ' },
  { name: '😀a' },
  { name: 'x'.repeat(61) },
  { name: 'Ayesha\u0000' },
  { name: null },
  { name: 'Ayesha', acceptsTerms: false },
  { name: 'Ayesha', isAdmin: true },
  { name: 'Ayesha', expertStatus: 'APPROVED' },
])('refuses %j', (change) => {
  expect(profileChangeSchema.safeParse(change).success).toBe(false);
});

it('writes an email the same way every time', () => {
  expect(emailSchema.parse(' Ayesha@Example.test ')).toBe('ayesha@example.test');
  for (const bad of ['', 'ayesha', 'ayesha@', 'a b@example.test']) {
    expect(emailSchema.safeParse(bad).success).toBe(false);
  }
});
