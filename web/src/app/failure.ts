import type { ApiError, ErrorCode } from '../../../shared/api';

/** A request that did not work, with the id she can send to report it. */
export class Failure extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly requestId: string | null = null,
    /** True when no answer came back at all, so her connection may be the cause. */
    readonly noReply = false,
  ) {
    super(code);
  }
}

/** What to tell her about a failure that she cannot put right herself. */
export const explain = (failure: Failure): string =>
  failure.noReply
    ? 'Could not reach the app. Check your connection and try again.'
    : 'Something went wrong in the app, not on your side. Try again in a minute.';

/** fetch, but a lost connection becomes a Failure like any other. */
export async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Failure('unavailable', null, true);
  }
}

export async function failureFrom(response: Response): Promise<Failure> {
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  return new Failure(body?.error ?? 'unavailable', body?.requestId ?? null);
}
