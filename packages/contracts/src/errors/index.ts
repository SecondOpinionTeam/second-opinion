import { z } from 'zod';

// The usual code for each status. A feature may return a more precise one, such as OFFER_TAKEN.
export const errorCodes = {
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'INVALID_INPUT',
  429: 'TOO_MANY_REQUESTS',
  500: 'INTERNAL_ERROR',
  503: 'UNAVAILABLE',
} as const;

export type ErrorStatus = keyof typeof errorCodes;

// Every failed backend request returns exactly this. Nothing about the cause may be added.
export const requestErrorSchema = z.strictObject({
  status: z.literal([401, 403, 404, 409, 422, 429, 500, 503]),
  code: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  requestId: z.uuid(),
});

export type RequestError = z.infer<typeof requestErrorSchema>;
