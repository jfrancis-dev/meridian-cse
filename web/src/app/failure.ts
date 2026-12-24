import type { ApiError, ErrorCode } from '../../../shared/api';

/** A request that did not work, with the id she can send to report it. */
export class Failure extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly requestId: string | null = null,
  ) {
    super(code);
  }
}

/** fetch, but a lost connection becomes a Failure like any other. */
export async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw new Failure('unavailable');
  }
}

export async function failureFrom(response: Response): Promise<Failure> {
  const body = (await response.json().catch(() => null)) as Partial<ApiError> | null;
  return new Failure(body?.error ?? 'unavailable', body?.requestId ?? null);
}
