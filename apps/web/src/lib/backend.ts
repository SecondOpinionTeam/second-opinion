import { requestErrorSchema } from '@second-opinion/contracts/errors';

const timeoutMs = 10_000;

export class BackendError extends Error {
  constructor(
    readonly code: string,
    // Quote this to find the matching entry in the backend's logs.
    readonly requestId?: string,
    // How long to wait before trying again, if the backend said so.
    readonly waitSeconds?: number,
  ) {
    super(code);
  }
}

// The one way for screens to call the backend. The reply is checked before anyone uses it.
export async function callBackend<T>(
  path: `/v1/${string}`,
  schema: { parse(data: unknown): T },
  init: RequestInit = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const response = await fetch(path, {
    cache: 'no-store',
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
  });
  if (!response.ok) {
    // The backend may be unreachable, so the reply is not always in our format.
    const problem = requestErrorSchema.safeParse(await response.json().catch(() => null));
    if (!problem.success) throw new BackendError('UNAVAILABLE');
    const wait = Number(response.headers.get('Retry-After')) || undefined;
    throw new BackendError(problem.data.code, problem.data.requestId, wait);
  }
  return schema.parse(await response.json());
}
