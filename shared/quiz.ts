import { z } from 'zod';
import { bossSize } from './path.js';
import { diagnosticSize } from './picking.js';
import { publicQuestion } from './question.js';

// Postgres cannot store the character NUL.
const storable = (text: string) => !text.includes('\0');
export const bankId = z.string().min(1).max(100).refine(storable);
const position = z.number().int().min(1).max(4);

/** What she types, at most 1000 characters. */
export const noteText = z.string().trim().max(1000).refine(storable);

/** Starts a session. The browser makes the id, so sending it again never makes a second session. */
export const newSession = z
  .object({
    id: z.uuid(),
    kind: z.enum(['practice', 'review', 'diagnostic', 'boss']), // a mock starts at its own route
    topic: bankId.optional(),
    skill: bankId.optional(),
    /** Retries this one of her mistakes, due or not. */
    question: z.uuid().optional(),
    count: z.number().int().min(1).max(50),
  })
  .refine((wanted) => !wanted.question || wanted.kind === 'review')
  // The starting test covers everything, so nothing about it can be chosen.
  .refine(({ kind, topic, skill, count }) => kind !== 'diagnostic' || (count === diagnosticSize && !topic && !skill))
  // A boss asks about one topic, as a whole.
  .refine(({ kind, topic, skill, count }) => kind !== 'boss' || (count === bossSize && !!topic && !skill));
export type NewSession = z.infer<typeof newSession>;

/** One answer. The browser makes the id, so sending it again never saves a second one. */
export const newAnswer = z.object({
  id: z.uuid(),
  questionId: z.uuid(),
  chosen: position,
  /** How long she took, at most one hour. */
  ms: z.number().int().min(0).max(3_600_000),
});
export type NewAnswer = z.infer<typeof newAnswer>;

/** Why she missed a question, in her own view. */
export const missReason = z.enum(['concept', 'careless', 'rushed', 'guessed']);
export type MissReason = z.infer<typeof missReason>;

/** Everything about an answer that the question itself does not show. */
export const explanation = z.object({
  correct: z.boolean(),
  chosen: position,
  answer: position,
  /** By position, for all four options. */
  rationales: z.record(z.string(), z.string()),
  solution: z.string(),
  trap: z.string().nullable(),
  source: z.object({ title: z.string(), url: z.string(), locator: z.string() }).nullable(),
});
export type Explanation = z.infer<typeof explanation>;

/** Sent only after the answer is saved. */
export const feedback = explanation.extend({
  /** What this answer earned. */
  xp: z.number().int(),
  /** What this answer did to the card of a mistake: a due review was right, or it is mastered now. */
  card: z.enum(['cracked', 'mastered']).nullable(),
  /** Where the question stands now in her mistakes, or null if she never missed it. */
  review: z.object({ dueOn: z.iso.date().nullable(), streak: z.number().int(), mastered: z.boolean() }).nullable(),
  /** The reason saved with that mistake, if there is one. */
  reason: missReason.nullable(),
});
export type Feedback = z.infer<typeof feedback>;

/** A practice, review, diagnostic, boss or mock, with its questions in a fixed order. */
export const quizSession = z.object({
  id: z.uuid(),
  kind: z.enum(['practice', 'review', 'diagnostic', 'boss', 'mock']),
  finishedAt: z.iso.datetime().nullable(),
  questions: z.array(publicQuestion),
  /** By question id, only for those she has answered. */
  feedback: z.record(z.string(), feedback),
});
export type QuizSession = z.infer<typeof quizSession>;

const score = z.object({ answered: z.number().int(), correct: z.number().int() });
const subtestResult = score.extend({ id: z.string(), name: z.string() });
export type SubtestResult = z.infer<typeof subtestResult>;

/** A boss that has ended. `xp` is what the win paid, or 0. */
const bossResult = z.object({ topic: z.object({ id: z.string(), name: z.string() }), won: z.boolean(), xp: z.number().int() });
export type BossResult = z.infer<typeof bossResult>;

/** `subtests` is only for the starting test, `boss` only for a boss with at least one answer. */
export const sessionResult = score.extend({ subtests: z.array(subtestResult).optional(), boss: bossResult.optional() });
export type SessionResult = z.infer<typeof sessionResult>;

const sessionPlace = z.object({ id: z.uuid(), answered: z.number().int(), total: z.number().int() });

/**
 * `open` is the newest practice that is not finished. `due` counts the reviews she can do now. `diagnostic` is her
 * starting test, or null if she never started it. `boss` is her newest boss that is not finished, with the name of its topic. `plan` is her day in questions: its size, what is left of it, and
 * whether she finished a lesson for the first time today.
 */
export const today = z.object({
  open: sessionPlace.nullable(),
  due: z.number().int(),
  diagnostic: sessionPlace.extend({ finished: z.boolean() }).nullable(),
  boss: sessionPlace.extend({ topic: z.string() }).nullable().optional(),
  plan: z.object({ size: z.number().int(), left: z.number().int(), lessonDone: z.boolean() }),
});
export type Today = z.infer<typeof today>;

/** A problem with a question. The limits are those of `db/003_hardening.sql`. */
export const newReport = z.object({
  id: z.uuid(),
  questionId: z.uuid(),
  version: z.number().int().min(1).max(2_147_483_647),
  reason: z.enum(['wrong_answer', 'unclear', 'display', 'other']),
  note: noteText.optional(),
});
export type NewReport = z.infer<typeof newReport>;

const progress = z.object({
  id: z.string(),
  name: z.string(),
  /** Questions that can be practised now. */
  live: z.number().int(),
  attempts: z.number().int(),
  /** Correct answers divided by attempts, from 0 to 1. Null without attempts. */
  accuracy: z.number().min(0).max(1).nullable(),
});

export const topicList = z.object({
  topics: z.array(
    progress.extend({
      subtest: z.object({ id: z.string(), name: z.string() }),
      skills: z.array(progress),
    }),
  ),
});
export type TopicList = z.infer<typeof topicList>;
