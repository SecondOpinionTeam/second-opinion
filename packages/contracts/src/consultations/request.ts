import { z } from 'zod';

// Counts whole characters, as the database does, and refuses the hidden ones it can't keep.
const oneLine = z
  .string()
  .trim()
  .regex(/^\P{Cc}{1,100}$/u);

// What a shopper sends. The price, times and status are missing on purpose: the backend sets them.
export const consultationRequestSchema = z
  .strictObject({
    model: oneLine,
    // What the seller asks for, in paisa like every price. At most Rs 10 million.
    offeredMinor: z.int().positive().max(1_000_000_000).optional(),
    purpose: z.enum(['STUDY', 'WORK', 'GAMING', 'OTHER']),
    otherPurpose: oneLine.optional(),
    question: z
      .string()
      .trim()
      .regex(/^(?:\P{Cc}|[\n\r\t]){1,1000}$/u),
  })
  .refine(({ purpose, otherPurpose }) => purpose === 'OTHER' || otherPurpose === undefined, {
    path: ['otherPurpose'],
    message: 'Only for the purpose OTHER',
  });

export type ConsultationRequest = z.infer<typeof consultationRequestSchema>;

// The page makes a new key for each request, and sends the same one when it tries again.
export const requestKeyHeader = 'Idempotency-Key';
export const requestKeySchema = z.uuid();
