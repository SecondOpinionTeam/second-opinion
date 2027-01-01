import { describe, expect, it } from 'vitest';
import { consultationRequestSchema } from '../src/consultations/request.ts';

const request = {
  model: 'ThinkPad T480',
  offeredMinor: 7_800_000,
  purpose: 'STUDY',
  question: 'Is this fair?\nThe seller says the battery is new.',
};

describe('consultation request', () => {
  it('accepts a full request, one with only the required parts, and trims it', () => {
    expect(consultationRequestSchema.parse(request)).toEqual(request);
    const { offeredMinor: _, ...required } = request;
    expect(consultationRequestSchema.parse({ ...required, model: '  Dell 5490 ' })).toEqual({
      ...required,
      model: 'Dell 5490',
    });
  });

  it('allows a note about the purpose only for OTHER', () => {
    const other = { ...request, purpose: 'OTHER' };
    expect(consultationRequestSchema.safeParse(other).success).toBe(true);
    const note = { otherPurpose: 'Video editing' };
    expect(consultationRequestSchema.safeParse({ ...other, ...note }).success).toBe(true);
    expect(consultationRequestSchema.safeParse({ ...request, ...note }).success).toBe(false);
  });

  it('counts whole characters, so an emoji is one', () => {
    const model = (text: string) =>
      consultationRequestSchema.safeParse({ ...request, model: text });
    expect(model('💻'.repeat(100)).success).toBe(true);
    expect(model('💻'.repeat(101)).success).toBe(false);
  });

  it.each([
    { model: ' ' },
    { model: 'two\nlines' },
    { question: '' },
    { question: 'x'.repeat(1001) },
    { question: 'hidden \0 character' },
    { offeredMinor: 0 },
    { offeredMinor: 99.5 },
    { offeredMinor: '7800000' },
    { offeredMinor: 1_000_000_001 },
    { purpose: 'RESALE' },
    { pricing: { dueMinor: 0 } },
    { status: 'LIVE' },
    { shopperId: 'f4b61f76-41e8-4cd5-99ef-a149bb79403b' },
  ])('refuses %o', (change) => {
    expect(consultationRequestSchema.safeParse({ ...request, ...change }).success).toBe(false);
  });
});
