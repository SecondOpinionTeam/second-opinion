import { expertStatusSchema } from '@second-opinion/contracts/auth';
import { z } from 'zod';

const experienceSchema = z.enum(['UNDER_1', 'FROM_1_TO_3', 'FROM_4']);
export type Experience = z.infer<typeof experienceSchema>;

const hourSchema = z.enum(['MORNINGS', 'AFTERNOONS', 'EVENINGS']);
export type Hour = z.infer<typeof hourSchema>;

const hoursSchema = z
  .array(hourSchema)
  .refine((hours) => new Set(hours).size === hours.length, 'The same one twice');

// Counts whole characters, as the database does, and refuses the hidden ones it can't keep.
export const skillsSchema = z
  .string()
  .trim()
  .regex(/^(?:\P{Cc}|[\n\r\t]){1,1000}$/u);
export const shopDetailsSchema = z
  .string()
  .trim()
  .regex(/^\P{Cc}{1,200}$/u);

// A Pakistani mobile number, typed the way people do: 0300 1234567, +92 300 1234567 or without
// spaces. We always keep +923001234567.
export const phoneSchema = z
  .string()
  .max(30)
  .transform((typed) =>
    typed.replace(/[\s()-]/g, '').replace(/^(?:(?:\+|00)?92)?0?(?=3\d{9}$)/, '+92'),
  )
  .pipe(z.string().regex(/^\+923\d{9}$/));

// A draft may miss anything.
export const applicationDraftSchema = z
  .strictObject({
    experience: experienceSchema.nullable(),
    skills: skillsSchema.nullable(),
    earnsFromShop: z.boolean().nullable(),
    shopDetails: shopDetailsSchema.nullable(),
    hours: hoursSchema,
    phone: phoneSchema.nullable(),
  })
  .refine(({ earnsFromShop, shopDetails }) => earnsFromShop || shopDetails === null, {
    path: ['shopDetails'],
    message: 'Only for someone who earns from a shop',
  });

export type ApplicationDraft = z.infer<typeof applicationDraftSchema>;

// What an expert sends. Nothing may be missing, and links to a shop must be explained.
export const applicationSchema = z
  .strictObject({
    experience: experienceSchema,
    skills: skillsSchema,
    earnsFromShop: z.boolean(),
    shopDetails: shopDetailsSchema.nullable(),
    hours: hoursSchema.min(1),
    phone: phoneSchema,
    acceptsTerms: z.literal(true),
  })
  .refine(({ earnsFromShop, shopDetails }) => earnsFromShop === (shopDetails !== null), {
    path: ['shopDetails'],
    message: 'Needed exactly when someone earns from a shop',
  });

export type Application = z.infer<typeof applicationSchema>;

// What the expert sees of their own application. The status is empty until they first send it.
export const myApplicationSchema = z.strictObject({
  status: expertStatusSchema.nullable(),
  // Why it was rejected.
  feedback: z.string().nullable(),
  sentAt: z.iso.datetime().nullable(),
  answers: applicationDraftSchema,
});

export type MyApplication = z.infer<typeof myApplicationSchema>;
