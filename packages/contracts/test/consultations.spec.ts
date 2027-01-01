import { describe, expect, it } from 'vitest';
import {
  canAccessSession,
  consultationSchema,
  invitationSchema,
  isInvitationOpen,
  nextSnapshotSchema,
  pilotOffer,
  pilotPricingSchema,
} from '../src/consultations/index.ts';
import { requestErrorSchema } from '../src/errors/index.ts';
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
  roomReady,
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

describe('invitation window', () => {
  it('checks the server clock at both boundaries and closes when matching stops', () => {
    const issued = Date.parse(invitation.issuedAt);
    const expires = Date.parse(invitation.expiresAt);
    expect(isInvitationOpen(searching, invitation, issued - 1)).toBe(false);
    expect(isInvitationOpen(searching, invitation, issued)).toBe(true);
    expect(isInvitationOpen(searching, invitation, expires - 1)).toBe(true);
    expect(isInvitationOpen(searching, invitation, expires)).toBe(false);
    expect(isInvitationOpen(connecting, invitation, issued)).toBe(false);
    expect(
      isInvitationOpen(searching, { ...invitation, expiresAt: searching.connectBy }, issued),
    ).toBe(false);
  });

  it('bounds the last invitation by the original request deadline', () => {
    const finalBatch = {
      ...invitation,
      issuedAt: '2027-01-04T09:01:55Z',
      expiresAt: searching.connectBy,
    };
    const lastMs = Date.parse(searching.connectBy) - 1;
    expect(isInvitationOpen(searching, finalBatch, lastMs)).toBe(true);
    expect(isInvitationOpen(searching, finalBatch, lastMs + 1)).toBe(false);
    expect(
      isInvitationOpen(searching, { ...finalBatch, expiresAt: '2027-01-04T09:02:01Z' }, lastMs),
    ).toBe(false);
  });

  it('allows up to 20 seconds, including a shorter final batch', () => {
    invitationSchema.parse(invitation);
    invitationSchema.parse({ ...invitation, issuedAt: '2027-01-04T09:00:19.999Z' });
  });

  it.each([
    { issuedAt: undefined },
    { issuedAt: 'not-a-date' },
    { expiresAt: invitation.issuedAt },
    { expiresAt: '2027-01-04T08:59:59Z' },
    { expiresAt: '2027-01-04T09:00:20.001Z' },
    { expiresAt: '2027-01-05T09:00:00Z' },
  ])('rejects missing, reversed or oversized times %o', (change) => {
    expect(invitationSchema.safeParse({ ...invitation, ...change }).success).toBe(false);
  });
});

describe('connecting updates and close reasons', () => {
  it('allows room readiness to advance without starting the call', () => {
    const { next } = nextSnapshotSchema.parse({ previous: connecting, next: roomReady });
    expect(next.startedAt).toBeNull();
    expect(next.endsAt).toBeNull();
    nextSnapshotSchema.parse({ previous: roomReady, next: live });
  });

  it('keeps the original deadline and rejects stale, regressing or private updates', () => {
    for (const next of [
      { ...roomReady, revision: connecting.revision },
      { ...roomReady, createdAt: '2027-01-04T09:00:01Z', connectBy: '2027-01-04T09:02:01Z' },
      { ...roomReady, roomToken: 'private' },
    ]) {
      expect(nextSnapshotSchema.safeParse({ previous: connecting, next }).success).toBe(false);
    }
    expect(
      nextSnapshotSchema.safeParse({ previous: roomReady, next: { ...connecting, revision: 4 } })
        .success,
    ).toBe(false);
    expect(consultationSchema.safeParse({ ...searching, roomReady: true }).success).toBe(false);
  });

  it('requires a public reason specific to each terminal state', () => {
    for (const reason of ['SHOPPER_CANCELLED', 'NO_LONGER_NEEDED', 'WAIT_TOO_LONG']) {
      consultationSchema.parse({ ...cancelled, reason });
    }
    for (const reason of ['ROOM_SETUP_FAILED', 'EXPERT_WITHDREW', 'SAFETY_BLOCK']) {
      consultationSchema.parse({ ...failed, reason });
    }
    for (const state of [cancelled, failed, expired]) {
      expect(consultationSchema.safeParse({ ...state, reason: undefined }).success).toBe(false);
      expect(
        consultationSchema.safeParse({ ...state, reason: 'arbitrary private note' }).success,
      ).toBe(false);
    }
    expect(consultationSchema.safeParse({ ...cancelled, reason: failed.reason }).success).toBe(
      false,
    );
    expect(consultationSchema.safeParse({ ...failed, reason: cancelled.reason }).success).toBe(
      false,
    );
    expect(consultationSchema.safeParse({ ...live, reason: failed.reason }).success).toBe(false);
  });
});

describe('one consultation clock', () => {
  it('accepts the complete set of snapshots, including the issue example', () => {
    for (const state of [
      searching,
      connecting,
      roomReady,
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
    nextSnapshotSchema.parse({ previous: connecting, next: { ...live, revision: 3 } });
    nextSnapshotSchema.parse({ previous: live, next: { ...live, revision: 5 } });
    nextSnapshotSchema.parse({ previous: live, next: completed });
  });

  it('treats equivalent UTC timestamps as the same moment', () => {
    nextSnapshotSchema.parse({
      previous: live,
      next: {
        ...completed,
        createdAt: '2027-01-04T09:00:00.000Z',
        connectBy: '2027-01-04T09:02:00.000Z',
        startedAt: '2027-01-04T09:00:45.000Z',
        endsAt: '2027-01-04T09:05:45.000Z',
      },
    });
  });

  it('rejects a one-millisecond shift even when both clock durations stay valid', () => {
    for (const times of [
      { createdAt: '2027-01-04T09:00:00.001Z', connectBy: '2027-01-04T09:02:00.001Z' },
      { startedAt: '2027-01-04T09:00:45.001Z', endsAt: '2027-01-04T09:05:45.001Z' },
    ]) {
      const next = consultationSchema.parse({ ...completed, ...times });
      expect(nextSnapshotSchema.safeParse({ previous: live, next }).success).toBe(false);
    }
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
        nextSnapshotSchema.safeParse({
          previous,
          next: { ...searching, revision: previous.revision + 1 },
        }).success,
      ).toBe(false);
    }
  });
});
