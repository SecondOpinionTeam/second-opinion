import { describe, expect, it } from 'vitest';
import {
  canAccessSession,
  consultationSchema,
  invitationSchema,
  nextSnapshotSchema,
  pilotOffer,
  pilotPricingSchema,
  requestErrorSchema,
} from '../src/consultations/index.ts';
import {
  cancelled,
  completed,
  conflictingClaim,
  connecting,
  expired,
  failed,
  interrupted,
  invitation,
  live,
  searching,
} from './fixtures.ts';

describe('free offer', () => {
  it('uses minor units and requires no payment to connect', () => {
    expect(pilotOffer).toEqual(searching.pricing);
    expect(pilotOffer.dueMinor).toBe(0);
    nextSnapshotSchema.parse({ previous: searching, next: connecting });
  });

  it.each([
    { currency: 'USD' },
    { dueMinor: 1 },
    { discountMinor: 0 },
    { referenceMinor: -1, discountMinor: -1 },
    { referenceMinor: 1.5, discountMinor: 1.5 },
    { dueMinor: '0' },
    { paymentId: 'unwanted' },
  ])('rejects an invalid offer %o', (change) => {
    expect(pilotPricingSchema.safeParse({ ...pilotOffer, ...change }).success).toBe(false);
  });
});

describe('visibility', () => {
  const pair = { shopperId: 'buyer', acceptedExpertId: 'winner' };
  const now = Date.parse(live.startedAt);

  it('allows only the shopper and successful claimant during their active session', () => {
    for (const state of [connecting, live]) {
      expect(canAccessSession(state, pair, 'buyer', now)).toBe(true);
      expect(canAccessSession(state, pair, 'winner', now)).toBe(true);
      expect(canAccessSession(state, pair, 'loser', now)).toBe(false);
      expect(canAccessSession(state, { ...pair, acceptedExpertId: null }, 'buyer', now)).toBe(
        false,
      );
    }
    for (const state of [searching, completed, expired, cancelled, failed, interrupted]) {
      expect(canAccessSession(state, pair, 'winner', now)).toBe(false);
    }
  });

  it('revokes access at the deadline even if a background job has not run', () => {
    expect(canAccessSession(connecting, pair, 'buyer', Date.parse(connecting.connectBy))).toBe(
      false,
    );
    expect(canAccessSession(live, pair, 'buyer', Date.parse(live.endsAt) - 1)).toBe(true);
    expect(canAccessSession(live, pair, 'winner', Date.parse(live.endsAt))).toBe(false);
    expect(canAccessSession(live, { ...pair, acceptedExpertId: 'buyer' }, 'buyer', now)).toBe(
      false,
    );
  });

  it('limits the invitation and the losing claim to their public fields', () => {
    expect(invitationSchema.parse(invitation)).toEqual(invitation);
    expect(requestErrorSchema.parse(conflictingClaim)).toEqual(conflictingClaim);
    for (const extra of [
      { question: 'private' },
      { shopperId: 'private' },
      { attachments: [] },
      { roomToken: 'private' },
    ]) {
      expect(invitationSchema.safeParse({ ...invitation, ...extra }).success).toBe(false);
      expect(requestErrorSchema.safeParse({ ...conflictingClaim, ...extra }).success).toBe(false);
    }
  });
});

describe('one consultation clock', () => {
  it('accepts the complete set of snapshots, including the issue example', () => {
    for (const state of [
      searching,
      connecting,
      live,
      completed,
      interrupted,
      expired,
      failed,
      cancelled,
    ]) {
      expect(consultationSchema.parse(state)).toEqual(state);
    }
  });

  it.each([
    { ...searching, connectBy: '2027-01-04T09:02:01Z' },
    { ...connecting, startedAt: live.startedAt },
    { ...live, startedAt: '2027-01-04T08:59:59Z', endsAt: '2027-01-04T09:04:59Z' },
    { ...live, startedAt: live.connectBy, endsAt: '2027-01-04T09:07:00Z' },
    { ...live, endsAt: '2027-01-04T09:05:46Z' },
    { ...live, startedAt: 'not-a-date' },
    { ...completed, endsAt: null },
    { ...expired, reason: 'JOIN_TIMEOUT', revision: 0 },
  ])('rejects invalid dates, deadlines or revisions in $status', (state) => {
    expect(consultationSchema.safeParse(state).success).toBe(false);
  });

  it('permits retries and rejoining without moving the clocks', () => {
    nextSnapshotSchema.parse({ previous: searching, next: { ...searching, revision: 2 } });
    nextSnapshotSchema.parse({ previous: connecting, next: live });
    nextSnapshotSchema.parse({ previous: live, next: { ...live, revision: 4 } });
    nextSnapshotSchema.parse({ previous: live, next: completed });
  });

  it('distinguishes empty supply, a late join, cancellations and lost connections', () => {
    for (const next of [expired, { ...expired, reason: 'NO_EXPERT' }, cancelled]) {
      nextSnapshotSchema.parse({ previous: searching, next });
    }
    for (const next of [
      failed,
      { ...expired, reason: 'JOIN_TIMEOUT', revision: 3 },
      { ...cancelled, revision: 3 },
    ]) {
      nextSnapshotSchema.parse({ previous: connecting, next });
    }
    nextSnapshotSchema.parse({ previous: live, next: interrupted });
  });

  it('rejects illegal jumps, stale updates and changes to the original snapshot', () => {
    for (const next of [
      { ...live, revision: 2 },
      { ...connecting, revision: 1 },
      { ...connecting, id: invitation.id },
      { ...connecting, pricing: { ...pilotOffer, referenceMinor: 100, discountMinor: 100 } },
      { ...connecting, createdAt: '2027-01-04T09:00:10Z', connectBy: '2027-01-04T09:02:10Z' },
      { ...expired, reason: 'JOIN_TIMEOUT' },
    ]) {
      expect(nextSnapshotSchema.safeParse({ previous: searching, next }).success).toBe(false);
    }
    expect(
      nextSnapshotSchema.safeParse({
        previous: live,
        next: {
          ...completed,
          startedAt: '2027-01-04T09:00:46Z',
          endsAt: '2027-01-04T09:05:46Z',
        },
      }).success,
    ).toBe(false);
  });

  it('never reopens a terminal state', () => {
    for (const previous of [completed, interrupted, expired, cancelled, failed]) {
      expect(
        nextSnapshotSchema.safeParse({ previous, next: { ...searching, revision: 5 } }).success,
      ).toBe(false);
    }
  });
});
