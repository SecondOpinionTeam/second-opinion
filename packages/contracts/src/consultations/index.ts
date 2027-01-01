import { z } from 'zod';

export const connectionWindowSeconds = 120;
export const callDurationSeconds = 300;
export const invitationWindowSeconds = 20;

const instant = z.iso.datetime();
const minorUnits = z.int().positive();

function sameInstant(left: string | null, right: string | null) {
  if (left === null || right === null) return left === right;
  return Date.parse(left) === Date.parse(right);
}

export const pilotPricingSchema = z
  .strictObject({
    policy: z.literal('FREE_PILOT'),
    currency: z.literal('PKR'),
    referenceMinor: minorUnits,
    discountMinor: minorUnits,
    dueMinor: z.literal(0),
  })
  .refine((price) => price.referenceMinor === price.discountMinor, {
    message: 'The pilot discount must cover the full reference price',
  });

export type PilotPricing = z.infer<typeof pilotPricingSchema>;

export const pilotOffer = Object.freeze(
  pilotPricingSchema.parse({
    policy: 'FREE_PILOT',
    currency: 'PKR',
    referenceMinor: 49900,
    discountMinor: 49900,
    dueMinor: 0,
  }),
);

// Strict allowlists prevent a room URL, shopper data or a quote from leaking to other invitees.
export const invitationSchema = z
  .strictObject({
    id: z.uuid(),
    category: z.literal('LAPTOP'),
    policy: z.literal('FREE_PILOT'),
    durationSeconds: z.literal(callDurationSeconds),
    issuedAt: instant,
    expiresAt: instant,
  })
  .refine(
    ({ issuedAt, expiresAt }) => {
      const windowMs = Date.parse(expiresAt) - Date.parse(issuedAt);
      return windowMs > 0 && windowMs <= invitationWindowSeconds * 1000;
    },
    {
      path: ['expiresAt'],
      message: `Invitations must expire within ${invitationWindowSeconds} seconds of issue`,
    },
  );

const base = {
  id: z.uuid(),
  revision: z.int().positive(),
  category: z.literal('LAPTOP'),
  pricing: pilotPricingSchema,
  createdAt: instant,
  connectBy: instant,
};

const waiting = { ...base, startedAt: z.null(), endsAt: z.null() };

// endsAt is the fixed timer limit. Finishing early does not move it.
export const consultationSchema = z
  .discriminatedUnion('status', [
    z.strictObject({ ...waiting, status: z.literal('SEARCHING') }),
    z.strictObject({
      ...waiting,
      status: z.literal('CONNECTING'),
      // Only readiness is public. The join endpoint supplies the private room grant.
      roomReady: z.boolean().optional(),
    }),
    z.strictObject({
      ...waiting,
      status: z.literal('CANCELLED'),
      reason: z.enum(['SHOPPER_CANCELLED', 'NO_LONGER_NEEDED', 'WAIT_TOO_LONG']),
    }),
    z.strictObject({
      ...waiting,
      status: z.literal('FAILED'),
      reason: z.enum(['ROOM_SETUP_FAILED', 'EXPERT_WITHDREW', 'SAFETY_BLOCK']),
    }),
    z.strictObject({
      ...waiting,
      status: z.literal('EXPIRED'),
      reason: z.enum(['NO_EXPERT', 'MATCH_TIMEOUT', 'JOIN_TIMEOUT']),
    }),
    z.strictObject({
      ...base,
      status: z.enum(['LIVE', 'COMPLETED', 'INTERRUPTED']),
      startedAt: instant,
      endsAt: instant,
    }),
  ])
  .superRefine((snapshot, ctx) => {
    const created = Date.parse(snapshot.createdAt);
    const deadline = Date.parse(snapshot.connectBy);
    if (deadline - created !== connectionWindowSeconds * 1000) {
      ctx.addIssue({
        code: 'custom',
        path: ['connectBy'],
        message: 'Connection deadline must be 120 seconds after creation',
      });
    }
    if (snapshot.startedAt === null) return;

    const start = Date.parse(snapshot.startedAt);
    if (start < created || start >= deadline) {
      ctx.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'Both participants must join before the deadline',
      });
    }
    if (Date.parse(snapshot.endsAt) - start !== callDurationSeconds * 1000) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The call timer must last five minutes',
      });
    }
  });

export type Consultation = z.infer<typeof consultationSchema>;
type Status = Consultation['status'];

// The shopper's request that is still going on, if there is one.
export const openConsultationSchema = z.strictObject({
  consultation: consultationSchema.nullable(),
});

export type OpenConsultation = z.infer<typeof openConsultationSchema>;

// The backend checks the stored invitation against its own request and clock
// before claiming it. Identity and exclusivity still belong to the transaction.
export function isInvitationOpen(
  current: Consultation,
  invitation: z.infer<typeof invitationSchema>,
  nowMs: number,
): boolean {
  if (current.status !== 'SEARCHING' || !invitationSchema.safeParse(invitation).success)
    return false;
  const issued = Date.parse(invitation.issuedAt);
  const expires = Date.parse(invitation.expiresAt);
  return (
    issued >= Date.parse(current.createdAt) &&
    expires <= Date.parse(current.connectBy) &&
    issued <= nowMs &&
    nowMs < expires
  );
}

const transitions: Record<Status, readonly Status[]> = {
  SEARCHING: ['SEARCHING', 'CONNECTING', 'CANCELLED', 'EXPIRED'],
  CONNECTING: ['CONNECTING', 'LIVE', 'CANCELLED', 'FAILED', 'EXPIRED'],
  LIVE: ['LIVE', 'COMPLETED', 'INTERRUPTED'],
  CANCELLED: [],
  FAILED: [],
  COMPLETED: [],
  INTERRUPTED: [],
  EXPIRED: [],
};

// For adjacent server transitions only. A client resuming after missed events
// fetches a fresh snapshot rather than guessing the intervening transitions.
export const nextSnapshotSchema = z
  .strictObject({
    previous: consultationSchema,
    next: consultationSchema,
  })
  .refine(
    ({ previous, next }) => {
      if (!transitions[previous.status].includes(next.status)) return false;
      if (previous.status === 'CONNECTING' && next.status === 'CONNECTING') {
        if (previous.roomReady && !next.roomReady) return false;
      }
      if (next.status === 'EXPIRED') {
        const joinedTooLate = next.reason === 'JOIN_TIMEOUT';
        if (joinedTooLate !== (previous.status === 'CONNECTING')) return false;
      }
      return (
        previous.id === next.id &&
        sameInstant(previous.createdAt, next.createdAt) &&
        sameInstant(previous.connectBy, next.connectBy) &&
        previous.pricing.referenceMinor === next.pricing.referenceMinor &&
        next.revision === previous.revision + 1 &&
        (previous.status !== 'LIVE' ||
          (sameInstant(previous.startedAt, next.startedAt) &&
            sameInstant(previous.endsAt, next.endsAt)))
      );
    },
    { message: 'Invalid consultation transition' },
  );

// The API supplies the authenticated subject and persisted assignment.
// An invitation by itself must never grant chat, file or room access.
export function canAccessSession(
  current: Consultation,
  pair: { shopperId: string; acceptedExpertId: string | null },
  subject: string,
  nowMs: number,
): boolean {
  if (current.status !== 'CONNECTING' && current.status !== 'LIVE') return false;
  // A delayed timeout worker must never prolong access.
  const opens = current.startedAt ?? current.createdAt;
  const closes = current.endsAt ?? current.connectBy;
  return (
    nowMs >= Date.parse(opens) &&
    nowMs < Date.parse(closes) &&
    current.pricing.policy === 'FREE_PILOT' &&
    current.pricing.dueMinor === 0 &&
    Boolean(subject && pair.shopperId && pair.acceptedExpertId) &&
    pair.shopperId !== pair.acceptedExpertId &&
    (subject === pair.shopperId || subject === pair.acceptedExpertId)
  );
}
