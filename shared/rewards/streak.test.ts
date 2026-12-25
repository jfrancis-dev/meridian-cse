import { expect, test } from 'vitest';
import { streakOf } from './streak.js';

// January 4, 2027 is a Monday, so the weeks start on the 4th, 11th, 18th and 25th.
const january = (...days: number[]) => days.map((day) => `2027-01-${String(day).padStart(2, '0')}`);
const on = (today: number, ...days: number[]) => {
  const { days: count, longest, rested } = streakOf(january(...days), january(today)[0]!);
  return [count, longest, rested];
};

test('the calendar of these tests', () => expect(new Date('2027-01-04').getUTCDay()).toBe(1));

test.each<[string, number[], number[]]>([
  ['nothing yet', on(6), [0, 0, 0]],
  ['the first day', on(4, 4), [1, 1, 0]],
  ['three days in a row', on(6, 4, 5, 6), [3, 3, 0]],
  ['today does not count yet, and is not missed', on(7, 4, 5, 6), [3, 3, 0]],
  ['one rest day', on(8, 4, 5, 6), [3, 3, 1]],
  ['two missed days in a week keep it, and are not counted', on(8, 4, 5, 8), [3, 3, 0]],
  ['two rest days up to yesterday', on(8, 4, 5), [2, 2, 2]],
  ['the third missed day ends it, and the longest stays', on(9, 4, 5), [0, 2, 0]],
  ['three missed days that are apart end it too', on(10, 4, 6, 8, 10), [1, 3, 0]],
  ['today is never the third missed day', on(8, 4, 6), [2, 2, 1]],
  ['Saturday to Tuesday missed keeps it', on(13, 4, 5, 6, 7, 8, 13), [6, 6, 0]],
  ['the same, before today counts', on(13, 4, 5, 6, 7, 8), [5, 5, 4]],
  ['Saturday to Wednesday missed ends it', on(15, 4, 5, 6, 7, 8), [0, 5, 0]],
  ['Friday to Sunday missed ends it', on(11, 4, 5, 6, 7, 11), [1, 4, 0]],
  ['a new streak has two rest days of its own, also in the same week', on(10, 4, 8), [1, 1, 1]],
  ['the days before the first one are not missed', on(10, 8), [1, 1, 1]],
  ['a longer streak becomes the longest', on(23, 4, 5, 18, 19, 20, 21), [4, 4, 1]],
  ['a shorter one does not', on(19, 4, 5, 6, 18, 19), [2, 3, 0]],
])('%s', (_name, result, expected) => expect(result).toEqual(expected));

test('goes over the end of a month and a year', () => {
  expect(streakOf(['2026-12-30', '2026-12-31', '2027-01-01'], '2027-01-01')).toEqual({ days: 3, longest: 3, rested: 0 });
});
