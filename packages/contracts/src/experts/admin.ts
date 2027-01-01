import { type ExpertStatus, expertStatusSchema } from '@second-opinion/contracts/auth';
import { applicationDraftSchema } from '@second-opinion/contracts/experts';
import { z } from 'zod';

// What admins see and send. Everything here is only for them.

export const reasonSchema = z
  .string()
  .trim()
  .regex(/^(?:\P{Cc}|[\n\r\t]){1,500}$/u);

const nextStatuses: Record<ExpertStatus, ExpertStatus[]> = {
  WAITING: ['APPROVED', 'REJECTED'],
  APPROVED: ['SUSPENDED'],
  SUSPENDED: ['APPROVED'],
  // Until the expert sends it again.
  REJECTED: [],
};

// "from", "sentAt" and "lastDecisionId" say what the admin was looking at, so nobody decides on
// something that has changed since. The status alone isn't enough: it can change and change back.
export const decisionRequestSchema = z
  .strictObject({
    from: expertStatusSchema,
    to: expertStatusSchema,
    sentAt: z.iso.datetime().nullable(),
    lastDecisionId: z.uuid().nullable(),
    reason: reasonSchema.nullable(),
  })
  .refine(({ from, to }) => nextStatuses[from].includes(to), {
    path: ['to'],
    message: 'Not possible from this status',
  })
  .refine(({ to, reason }) => (reason !== null) === (to === 'REJECTED' || to === 'SUSPENDED'), {
    path: ['reason'],
    message: 'Needed exactly when rejecting or suspending',
  });

export type DecisionRequest = z.infer<typeof decisionRequestSchema>;

const applicant = {
  personId: z.uuid(),
  name: z.string(),
  status: expertStatusSchema,
  // Empty while a rejected expert is still changing it.
  sentAt: z.iso.datetime().nullable(),
};

export const applicantListSchema = z.strictObject({
  applicants: z.array(
    z.strictObject({
      ...applicant,
      lastDecision: z.strictObject({ by: z.string(), at: z.iso.datetime() }).nullable(),
    }),
  ),
});

export type ApplicantSummary = z.infer<typeof applicantListSchema>['applicants'][number];

export const applicantSchema = z.strictObject({
  ...applicant,
  isOwn: z.boolean(),
  // From the accounts service, which removes it together with the account.
  email: z.string().nullable(),
  answers: applicationDraftSchema.nullable(),
  // The newest one first.
  decisions: z.array(
    z.strictObject({
      id: z.uuid(),
      from: expertStatusSchema,
      to: expertStatusSchema,
      reason: z.string().nullable(),
      by: z.string(),
      at: z.iso.datetime(),
    }),
  ),
});

export type Applicant = z.infer<typeof applicantSchema>;
