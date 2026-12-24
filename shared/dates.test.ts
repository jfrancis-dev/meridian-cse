import { expect, test } from 'vitest';
import { daysBetween, manilaToday } from './dates.js';

test('the day changes at midnight in Manila, not in UTC', () => {
  expect(manilaToday(new Date('2027-01-03T15:59:59Z'))).toBe('2027-01-03'); // 23:59 in Manila
  expect(manilaToday(new Date('2027-01-03T16:00:00Z'))).toBe('2027-01-04'); // 00:00 in Manila
});

test('counts whole days', () => {
  expect(daysBetween('2026-12-25', '2027-03-14')).toBe(79);
  expect(daysBetween('2027-03-14', '2027-03-14')).toBe(0);
  expect(daysBetween('2027-03-15', '2027-03-14')).toBe(-1);
});
