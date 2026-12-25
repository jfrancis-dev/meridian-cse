import { expect, test } from 'vitest';
import { levelAt } from './levels.js';

test.each([
  [0, 1, 0, 25], [24, 1, 0, 25], [25, 2, 25, 100], [99, 2, 25, 100], [100, 3, 100, 225],
  [25_599, 32, 24_025, 25_600], [25_600, 33, 25_600, null], [1_000_000, 33, 25_600, null],
])('%i XP is level %i', (xp, level, from, next) => expect(levelAt(xp)).toEqual({ level, from, next }));

test('each level starts exactly where the one before it ends', () => {
  for (let level = 1; level < 33; level++) {
    const { next } = levelAt(25 * (level - 1) ** 2);
    expect(levelAt(next! - 1).level).toBe(level);
    expect(levelAt(next!)).toMatchObject({ level: level + 1, from: next });
  }
});
