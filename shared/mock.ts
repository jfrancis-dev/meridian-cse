import { z } from 'zod';
import { publicQuestion } from './question.js';
import { mockSize } from './mock-rules.js';

/** Starts a mock. The browser makes the id, but an open mock comes back with its own. */
export const newMock = z.object({ id: z.uuid(), count: z.literal(mockSize) });
export type NewMock = z.infer<typeof newMock>;

const position = z.literal([1, 2, 3, 4]);
/** Up to what the database can hold: a refused change would be a lost answer. */
const ms = z.number().int().min(0).max(2_147_483_647);

/** What she changed since the last request. A field that is left out keeps its value. */
export const draftChanges = z.object({
  changes: z
    .array(z.object({ questionId: z.uuid(), chosen: position.optional(), flagged: z.boolean().optional(), ms, at: z.iso.datetime() }))
    .min(1)
    .max(150),
});
export type DraftChanges = z.infer<typeof draftChanges>;

/** `total` counts the blank ones too, but not a question that was withdrawn before she answered it. */
export const mockResult = z.object({
  answered: z.number().int(),
  correct: z.number().int(),
  total: z.number().int(),
  xp: z.number().int(),
});
export type MockResult = z.infer<typeof mockResult>;

/** All that she may know about a mock. Before the end `result` is null, after it `questions` and `draft` are empty. */
export const mockState = z.object({
  id: z.uuid(),
  now: z.iso.datetime(),
  deadline: z.iso.datetime(),
  questions: z.array(publicQuestion),
  /** By question id, only for those she has touched. */
  draft: z.record(z.string(), z.object({ chosen: position.nullable(), flagged: z.boolean(), ms, at: z.iso.datetime() })),
  result: mockResult.nullable(),
});
export type MockState = z.infer<typeof mockState>;

/** Her open mock, also one whose time is over, and the last one that ended. */
export const mockList = z.object({
  now: z.iso.datetime(),
  open: z.object({ id: z.uuid(), answered: z.number().int(), total: z.number().int(), deadline: z.iso.datetime() }).nullable(),
  last: z.object({ id: z.uuid(), correct: z.number().int(), total: z.number().int() }).nullable(),
});
export type MockList = z.infer<typeof mockList>;
