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

/** What she can do about a failure. It is enough where another sentence already says what did not work. */
export const whatNow = (failure: Failure): string =>
  failure.noReply ? 'Check your connection and try again.' : 'Try again in a minute.';

/** What to tell her about a failure that she cannot put right herself. */
export const explain = (failure: Failure): string =>
  `${failure.noReply ? 'Could not reach the app.' : 'Something went wrong in the app, not on your side.'} ${whatNow(failure)}`;

/** For a review that finds none, because an answer that was sent late has just done the last one. */
export const nothingToReview = 'There is nothing to review here any more.';

const both = [new Failure('unavailable'), new Failure('unavailable', null, true)];
/** Every text of `explain`, for a room. */
export const explanations = both.map(explain);
/** Every text of `whatNow`. */
export const nextTries = both.map(whatNow);

const noReply = () => new Failure('unavailable', null, true);

/** fetch, but a lost connection, or no reply within 20 seconds, becomes a Failure like any other. */
export async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw noReply();
  }
}

/** The body of a reply. One that is cut off halfway counts as no reply. */
export async function read<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw noReply();
  }
}

export async function failureFrom(response: Response): Promise<Failure> {
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  return new Failure(body?.error ?? 'unavailable', body?.requestId ?? null);
}
