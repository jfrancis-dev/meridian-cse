import { z } from 'zod';
import { dailyChoices } from './plan.js';

/** Every error code the API can send (SPEC section 2), plus two for the sign-in form. */
export const errorCode = z.enum([
  'invalid',
  'signed_out',
  'not_member',
  'not_found',
  'session_finished',
  'question_withdrawn',
  'unavailable',
  'wrong_login',
  'too_many_tries',
]);
export type ErrorCode = z.infer<typeof errorCode>;

export const apiError = z.object({ error: errorCode, requestId: z.string() });
export type ApiError = z.infer<typeof apiError>;

export const signInBody = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
});

/** `token` is null when nobody is signed in. */
export const sessionResponse = z.object({ token: z.string().nullable() });

export const me = z.object({
  examDate: z.iso.date(),
  dailyMinutes: z.number().int(),
  daysLeft: z.number().int(),
  xp: z.number().int(),
  /** Days with enough answers: in a row now, and the most ever. `rested` counts the rest days since the last of them. */
  streak: z.object({ days: z.number().int(), longest: z.number().int(), rested: z.number().int() }).optional(),
});
export type Me = z.infer<typeof me>;

/** What she may change about herself. */
export const memberChange = z.object({ dailyMinutes: z.literal(dailyChoices) });
export type MemberChange = z.infer<typeof memberChange>;
