import { z } from 'zod';
import { publicQuestion } from './question.js';

// Postgres cannot store the character NUL, so an id never has one.
const bankId = z.string().min(1).max(100).refine((id) => !id.includes('\0'));

/** Starts a session. The browser makes the id, so sending it again never makes a second session. */
export const newSession = z.object({
  id: z.uuid(),
  kind: z.literal('practice'), // the other kinds come with their own tasks
  topic: bankId.optional(),
  skill: bankId.optional(),
  count: z.number().int().min(1).max(50),
});
export type NewSession = z.infer<typeof newSession>;

/** A practice, review, diagnostic or mock, with its questions in a fixed order. */
export const quizSession = z.object({
  id: z.uuid(),
  kind: z.enum(['practice', 'review', 'diagnostic', 'mock']),
  finishedAt: z.iso.datetime().nullable(),
  questions: z.array(publicQuestion),
});
export type QuizSession = z.infer<typeof quizSession>;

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
