import { expect, test } from 'vitest';
import { xpFor, type XpKind } from './xp.js';

const amounts: [XpKind, number][] = [
  ['correct', 10], ['review', 20], ['mastered', 50], ['lesson', 40], ['reason', 5], ['boss', 75], ['mock', 100],
];

test.each(amounts)('"%s" pays %i', (kind, xp) => expect(xpFor(kind)).toBe(xp));

test.each([[1, 10], [3, 10], [4, 15], [5, 15]])('a right answer at difficulty %i pays %i', (difficulty, xp) =>
  expect(xpFor('correct', difficulty)).toBe(xp),
);

test('difficulty changes nothing else', () => {
  for (const [kind, xp] of amounts.slice(1)) expect(xpFor(kind, 5), kind).toBe(xp);
});
