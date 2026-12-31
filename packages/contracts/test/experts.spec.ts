import {
  applicationDraftSchema,
  applicationSchema,
  phoneSchema,
} from '@second-opinion/contracts/experts';
import { describe, expect, it } from 'vitest';

const draft = {
  experience: null,
  skills: null,
  earnsFromShop: null,
  shopDetails: null,
  hours: [],
  phone: null,
};
const complete = {
  experience: 'UNDER_1',
  skills: '  Gaming laptops  ',
  earnsFromShop: false,
  shopDetails: null,
  hours: ['EVENINGS'],
  phone: '0300 1234567',
  acceptsTerms: true,
};

describe('expert applications', () => {
  it('accepts an empty draft but not an empty application', () => {
    expect(applicationDraftSchema.safeParse(draft).success).toBe(true);
    expect(applicationSchema.safeParse({ ...draft, acceptsTerms: true }).success).toBe(false);
  });

  it('counts whole characters and trims', () => {
    expect(applicationSchema.parse(complete).skills).toBe('Gaming laptops');
    const long = { ...complete, skills: '😀'.repeat(1000) };
    expect(applicationSchema.safeParse(long).success).toBe(true);
    expect(applicationSchema.safeParse({ ...long, skills: `${long.skills}a` }).success).toBe(false);
  });

  it('keeps every way of typing a mobile number in the same form', () => {
    const ways = ['0300 1234567', '0300-1234567', '3001234567', '+92 300 1234567', '923001234567'];
    for (const typed of [...ways, '0092 300 1234567', '+92 (0)300 1234567', '+923001234567']) {
      expect(phoneSchema.parse(typed)).toBe('+923001234567');
    }
    for (const wrong of ['', '0300 123456', '0300 12345678', '042 35761234', '+44 7700 900123']) {
      expect(phoneSchema.safeParse(wrong).success, wrong).toBe(false);
    }
  });

  it('wants shop details only from someone who earns from a shop', () => {
    const shopDetails = 'Repairs';
    for (const answers of [draft, complete]) {
      const schema = answers === draft ? applicationDraftSchema : applicationSchema;
      const check = (change: object) => schema.safeParse({ ...answers, ...change }).success;
      expect(check({ shopDetails })).toBe(false);
      expect(check({ earnsFromShop: false, shopDetails })).toBe(false);
      expect(check({ earnsFromShop: true, shopDetails })).toBe(true);
      expect(check({ earnsFromShop: true })).toBe(answers === draft);
    }
  });
});
