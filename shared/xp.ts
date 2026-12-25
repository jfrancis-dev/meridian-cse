// What each reward pays (PLAN section 8, "Points"). That it pays only once is up to the database.
import type { Schedule } from './schedule.js';

export type XpKind = 'correct' | 'review' | 'mastered' | 'lesson' | 'reason' | 'boss' | 'mock';

const amounts: Record<XpKind, number> = {
  correct: 10,
  review: 20,
  mastered: 50,
  lesson: 40,
  reason: 5,
  boss: 75,
  mock: 100,
};

/** `difficulty` is that of the question, from 1 to 5. It counts only for `correct`, which can't leave it out. */
export function xpFor(kind: Exclude<XpKind, 'correct'>, difficulty?: number): number;
export function xpFor(kind: XpKind, difficulty: number): number;
export function xpFor(kind: XpKind, difficulty = 1): number {
  return kind === 'correct' && difficulty >= 4 ? 15 : amounts[kind];
}

/** What an answer earns, from her schedule right before and after it. Whether it was paid before is not checked here. */
export function earnedBy(
  { questionId, correct, version }: { questionId: string; correct: boolean; version: number },
  before: Schedule | null,
  after: Schedule | null,
): { kind: XpKind; ref: string }[] {
  if (!correct) return [];
  const earned: { kind: XpKind; ref: string }[] = [{ kind: 'correct', ref: questionId }];
  if (before && after && after.streak > before.streak) earned.push({ kind: 'review', ref: `${questionId}:${before.dueOn}` });
  if (after?.state === 'mastered' && before?.state !== 'mastered')
    earned.push({ kind: 'mastered', ref: `${questionId}:${version}` });
  return earned;
}
