import { expect, test } from 'vitest';
import { isEnough, merge, minutesUsed, mockMinutes, placesOf, type DraftChange, type DraftEntry } from './mock-rules.js';

test('a mock has the pace of the real exam, in whole minutes', () => {
  expect([mockMinutes(50), mockMinutes(150)]).toEqual([63, 190]);
});

test('each subtest gets an equal part, and the first ones get the rest', () => {
  expect(placesOf(50, 4)).toEqual([13, 13, 12, 12]);
  expect(placesOf(150, 4)).toEqual([38, 38, 37, 37]);
  expect(placesOf(8, 4)).toEqual([2, 2, 2, 2]);
});

test('the bank is enough if each subtest can fill its own part', () => {
  expect(isEnough(150, [38, 38, 37, 37])).toBe(true);
  for (const live of [[37, 38, 37, 37], [38, 38, 37, 36], [600, 0, 400, 400]]) expect(isEnough(150, live), String(live)).toBe(false);
});

test('the time used ends with her or at the deadline, in whole minutes rounded up', () => {
  const used = (ended: string) => minutesUsed(new Date('2027-01-05T02:00:00Z'), new Date('2027-01-05T03:03:00Z'), new Date(ended));
  expect(['2027-01-05T02:57:00.001Z', '2027-01-05T02:58:00Z', '2027-01-05T03:03:00Z', '2027-01-08T00:00:00Z'].map(used)).toEqual([58, 58, 63, 63]);
});

const now = new Date('2027-01-05T02:00:00.000Z');
const at = (second: number) => new Date(Date.UTC(2027, 0, 5, 1, 0, second)).toISOString();
const all = (changes: DraftChange[]) => changes.reduce<DraftEntry | undefined>((entry, change) => merge(entry, change, now), undefined);

test('a first change fills in what it leaves out, and a later one keeps it', () => {
  expect(all([{ flagged: true, ms: 10, at: at(1) }])).toEqual({ chosen: null, flagged: true, ms: 10, at: at(1) });
  expect(all([{ chosen: 3, ms: 10, at: at(1) }])).toEqual({ chosen: 3, flagged: false, ms: 10, at: at(1) });
  expect(all([{ chosen: 3, ms: 10, at: at(1) }, { flagged: true, ms: 20, at: at(2) }])).toEqual({ chosen: 3, flagged: true, ms: 20, at: at(2) });
  expect(all([{ chosen: 3, flagged: true, ms: 10, at: at(1) }, { flagged: false, ms: 20, at: at(2) }])).toMatchObject({ chosen: 3, flagged: false });
});

test('the newest change wins in every order of arrival, and a repeat changes nothing', () => {
  const [a, b, c]: DraftChange[] = [
    { chosen: 1, flagged: true, ms: 10, at: at(1) }, { chosen: 2, flagged: false, ms: 20, at: at(2) }, { chosen: 4, flagged: true, ms: 30, at: at(3) },
  ];
  for (const order of [[a, b, c], [a, c, b], [b, a, c], [b, c, a], [c, a, b], [c, b, a], [a, b, c, a, b, c]])
    expect(all(order as DraftChange[])).toEqual({ chosen: 4, flagged: true, ms: 30, at: at(3) });
  // The same moment is not newer.
  expect(all([a!, { ...b!, at: a!.at }])).toEqual({ chosen: 1, flagged: true, ms: 10, at: at(1) });
});

test('the longer time stays, also if a newer change says less', () => {
  expect(all([{ chosen: 1, ms: 900, at: at(1) }, { chosen: 2, ms: 100, at: at(2) }])).toMatchObject({ chosen: 2, ms: 900 });
});

test('a time in the future becomes now, so that it cannot block what she does next', () => {
  const ahead = merge(undefined, { chosen: 1, ms: 1, at: '2027-01-05T05:00:00Z' }, now);
  expect(ahead.at).toBe(now.toISOString());
  const later = new Date(now.getTime() + 1000);
  expect(merge(ahead, { chosen: 2, ms: 1, at: later.toISOString() }, later)).toMatchObject({ chosen: 2, at: later.toISOString() });
});
