import { expect, test } from 'vitest';
import { addDays, daysBetween, manilaToday } from './dates.js';

test('the day changes at midnight in Manila, not in UTC', () => {
  expect(manilaToday(new Date('2027-01-03T15:59:59Z'))).toBe('2027-01-03'); // 23:59 in Manila
  expect(manilaToday(new Date('2027-01-03T16:00:00Z'))).toBe('2027-01-04'); // 00:00 in Manila
});

test('adds days over the end of a month and a year', () => {
  expect(addDays('2027-01-30', 3)).toBe('2027-02-02');
  expect(addDays('2027-02-26', 3)).toBe('2027-03-01');
  expect(addDays('2026-12-25', 14)).toBe('2027-01-08');
  expect(addDays('2027-01-05', 0)).toBe('2027-01-05');
});

test('counts whole days', () => {
  expect(daysBetween('2026-12-25', '2027-03-14')).toBe(79);
  expect(daysBetween('2027-03-14', '2027-03-14')).toBe(0);
  expect(daysBetween('2027-03-15', '2027-03-14')).toBe(-1);
});
