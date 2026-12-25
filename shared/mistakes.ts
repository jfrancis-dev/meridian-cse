import { z } from 'zod';
import { publicQuestion } from './question.js';
import { bankId, explanation, missReason, noteText } from './quiz.js';

export const mistakeState = z.enum(['learning', 'mastered', 'retired']);
export type MistakeState = z.infer<typeof mistakeState>;

/** The filters of the Mistake Notebook. All that are given must fit. */
export const mistakeFilter = z.object({
  topic: bankId.optional(),
  skill: bankId.optional(),
  reason: missReason.optional(),
  state: mistakeState.optional(),
});
export type MistakeFilter = z.infer<typeof mistakeFilter>;

/** What she adds to a mistake. An empty note removes the old one. */
export const mistakeChange = z
  .object({ reason: missReason.optional(), note: noteText.optional() })
  .refine(({ reason, note }) => reason !== undefined || note !== undefined);
export type MistakeChange = z.infer<typeof mistakeChange>;

const named = z.object({ id: z.string(), name: z.string() });

/** One line of the notebook, without the options or anything else that could reveal the answer. */
export const mistakeCard = z.object({
  questionId: z.uuid(),
  topic: named,
  skill: named,
  stem: z.string(),
  state: mistakeState,
  /** Correct reviews in a row. */
  streak: z.number().int(),
  dueOn: z.iso.date().nullable(),
  /** She can review it now. */
  due: z.boolean(),
  timesMissed: z.number().int(),
  reason: missReason.nullable(),
  note: z.string().nullable(),
  /** What happened to the question in the bank since she missed it. */
  notice: z.enum(['withdrawn', 'mastered_before', 'corrected']).nullable(),
});
export type MistakeCard = z.infer<typeof mistakeCard>;

/** `due` and `topics` are about the whole notebook, whatever the filters. */
export const mistakeList = z.object({
  due: z.number().int(),
  topics: z.array(named.extend({ skills: z.array(named) })),
  mistakes: z.array(mistakeCard),
});
export type MistakeList = z.infer<typeof mistakeList>;

/** The question as she saw it, with its answer. It stays complete when the bank hides the question. */
export const mistakeDetail = mistakeCard.extend({
  question: publicQuestion,
  explanation,
  canRetry: z.boolean(),
});
export type MistakeDetail = z.infer<typeof mistakeDetail>;
