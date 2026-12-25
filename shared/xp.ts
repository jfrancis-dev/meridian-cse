// What each reward pays (PLAN section 8, "Points"). That it pays only once is up to the database.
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

/** `difficulty` is that of the question, from 1 to 5. It counts only for `correct`. */
export function xpFor(kind: XpKind, difficulty = 1): number {
  return kind === 'correct' && difficulty >= 4 ? 15 : amounts[kind];
}
