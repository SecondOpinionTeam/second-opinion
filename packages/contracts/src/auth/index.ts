import { z } from 'zod';

// Written the same way every time, so one person can't look like two.
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

// Asks how long until this email may have another sign-in code.
export const codeWaitRequestSchema = z.strictObject({ email: emailSchema });

export type CodeWaitRequest = z.infer<typeof codeWaitRequestSchema>;

// Zero means now.
export const codeWaitSchema = z.strictObject({ waitSeconds: z.int().nonnegative() });

export type CodeWait = z.infer<typeof codeWaitSchema>;

// One box for the whole name. Control characters are refused, because the database can't keep them.
// Counts whole characters, as the database does. Three, so short names like Ali are welcome.
export const nameSchema = z
  .string()
  .trim()
  .regex(/^\P{Cc}{3,60}$/u);

export const expertStatusSchema = z.enum(['WAITING', 'APPROVED', 'REJECTED', 'SUSPENDED']);

export type ExpertStatus = z.infer<typeof expertStatusSchema>;

// What GET /me returns. The name is empty until a new person fills it in, and the expert status
// until they apply. Pages may use the role to decide what to show, but only the backend decides
// what is allowed. The email is not here: the accounts service keeps it.
export const profileSchema = z.strictObject({
  id: z.uuid(),
  name: nameSchema.nullable(),
  isAdmin: z.boolean(),
  expertStatus: expertStatusSchema.nullable(),
});

export type Profile = z.infer<typeof profileSchema>;

// A new person must also accept the terms. Later changes don't need to say so again.
export const profileChangeSchema = z.strictObject({
  name: nameSchema,
  acceptsTerms: z.literal(true).optional(),
});

export type ProfileChange = z.infer<typeof profileChangeSchema>;
