import { describe, expect, test } from 'vitest';
import type { Schedule } from './schedule.js';
import { earnedBy, xpFor, type XpKind } from './xp.js';

const amounts: [XpKind, number][] = [
  ['correct', 10], ['review', 20], ['mastered', 50], ['lesson', 40], ['reason', 5], ['boss', 75], ['mock', 100],
];

test.each(amounts)('"%s" pays %i', (kind, xp) => expect(xpFor(kind, 3)).toBe(xp));

test.each([[1, 10], [3, 10], [4, 15], [5, 15]])('a right answer at difficulty %i pays %i', (difficulty, xp) =>
  expect(xpFor('correct', difficulty)).toBe(xp),
);

test('difficulty changes nothing else', () => {
  for (const [kind, xp] of amounts.slice(1)) expect(xpFor(kind, 5), kind).toBe(xp);
});

test('only "correct" needs the difficulty', () => {
  expect(xpFor('review')).toBe(20);
  // @ts-expect-error Without it, a hard question would silently pay 10. The type check fails if this line is allowed.
  xpFor('correct');
});

describe('what an answer earns', () => {
  const learning = (streak: number, dueOn: string | null = '2027-01-05'): Schedule => ({
    state: 'learning', streak, dueOn, masteredVersion: null,
  });
  const mastered: Schedule = { state: 'mastered', streak: 4, dueOn: null, masteredVersion: 2 };
  const correct = { kind: 'correct', ref: 'q' };
  const review = { kind: 'review', ref: 'q:2027-01-05' };

  test.each<[string, boolean, Schedule | null, Schedule | null, object[]]>([
    ['right, never missed', true, null, null, [correct]],
    ['right on a due review', true, learning(1), learning(2, '2027-01-12'), [correct, review]],
    ['right on the fourth review', true, learning(3), mastered, [correct, review, { kind: 'mastered', ref: 'q:2' }]],
    ['right before it is due', true, learning(1), learning(1), [correct]],
    ['right, mastered already', true, mastered, mastered, [correct]],
    ['wrong, never missed', false, null, learning(0), []],
    ['wrong on a due review', false, learning(3), learning(0), []],
    ['wrong, mastered before', false, mastered, learning(0), []],
  ])('%s', (_name, right, before, after, earned) =>
    expect(earnedBy({ questionId: 'q', correct: right, version: 2 }, before, after)).toEqual(earned),
  );
});
