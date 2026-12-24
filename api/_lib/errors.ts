import type { ErrorCode } from '../../shared/api.js';

export const statusOf = {
  invalid: 400,
  signed_out: 401,
  wrong_login: 401,
  not_member: 403,
  not_found: 404,
  session_finished: 409,
  question_withdrawn: 409,
  too_many_tries: 429,
  unavailable: 503,
} as const satisfies Record<ErrorCode, number>;

/** An error the app knows how to show. Anything else becomes `unavailable`. */
export class AppError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}
