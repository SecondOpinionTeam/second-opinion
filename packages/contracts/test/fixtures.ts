// Synthetic wire examples. This file is deliberately outside the package exports.
const request = {
  id: 'f4b61f76-41e8-4cd5-99ef-a149bb79403b',
  category: 'LAPTOP',
  createdAt: '2027-01-04T09:00:00Z',
  connectBy: '2027-01-04T09:02:00Z',
  pricing: {
    policy: 'FREE_PILOT',
    currency: 'PKR',
    referenceMinor: 49900,
    discountMinor: 49900,
    dueMinor: 0,
  },
  startedAt: null,
  endsAt: null,
} as const;

export const searching = { ...request, status: 'SEARCHING', revision: 1 } as const;
export const connecting = { ...request, status: 'CONNECTING', revision: 2 } as const;
export const live = {
  ...request,
  status: 'LIVE',
  revision: 3,
  startedAt: '2027-01-04T09:00:45Z',
  endsAt: '2027-01-04T09:05:45Z',
} as const;
export const completed = { ...live, status: 'COMPLETED', revision: 4 } as const;
export const interrupted = { ...live, status: 'INTERRUPTED', revision: 4 } as const;
export const expired = {
  ...request,
  status: 'EXPIRED',
  reason: 'MATCH_TIMEOUT',
  revision: 2,
} as const;
export const cancelled = { ...request, status: 'CANCELLED', revision: 2 } as const;
export const failed = { ...request, status: 'FAILED', revision: 3 } as const;

export const invitation = {
  id: '25415ef7-100e-4e28-a2d8-5d7a45106e70',
  category: 'LAPTOP',
  durationSeconds: 300,
  policy: 'FREE_PILOT',
  expiresAt: '2027-01-04T09:00:20Z',
} as const;

export const conflictingClaim = {
  status: 409,
  code: 'INVITATION_CLOSED',
  requestId: '874c2d5c-f0df-43f1-aaeb-776e3f2b3d55',
} as const;
