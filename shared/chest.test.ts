import { expect, test } from 'vitest';
import { isReached, needFor, onlyOn, stickers } from './chest.js';

const reached = { level: 10, streak: 7, bosses: ['logic', 'word-analogy'], mocks: 2 };

test.each(['level:1', 'level:10', 'streak:7', 'streak:1', 'boss:logic', 'boss:word-analogy', 'mock:1', 'mock:2'])('%s is reached', (milestone) =>
  expect(isReached(milestone, reached)).toBe(true));

test.each([
  'level:11', 'streak:8', 'boss:grammar', 'boss:', 'boss', '', 'level', 'level:', 'level:0', 'level:-1', 'level:1.5', 'level:x',
  'Level:1', 'level: 1', 'level:1 ', 'day:1', onlyOn('2027-03-13'), 'logic', 'mock:3', 'mock:0', 'mock',
])('"%s" is not', (milestone) => expect(isReached(milestone, reached)).toBe(false));

test('without rewards and bosses nothing is reached', () => {
  for (const milestone of ['level:1', 'streak:1', 'boss:logic', 'mock:1'])
    expect(isReached(milestone, { level: 0, streak: 0, bosses: [], mocks: 0 })).toBe(false);
});

const nothing = { planDone: false, mock: false, due: 0, cleared: false, mixed: 0 };
const plan = { kind: 'plan' };
const mixed = (left: number) => ({ kind: 'mixed', left });
test.each<[string, Partial<typeof nothing>, object | null]>([
  ['2027-02-28', { mock: true, cleared: true, mixed: 10 }, plan],
  ['2027-02-28', { planDone: true, due: 3 }, null],
  ['2027-03-01', { planDone: true }, mixed(10)],
  ['2027-03-01', { cleared: true }, null],
  ['2027-03-01', { cleared: true, due: 2, mixed: 30 }, { kind: 'reviews', left: 2 }],
  ['2027-03-01', { mock: true, due: 2 }, null],
  ['2027-03-01', { mixed: 9 }, mixed(1)],
  ['2027-03-01', { mixed: 10 }, null],
  ['2027-03-12', {}, mixed(10)],
  ['2027-03-13', { due: 5 }, null],
  ['2027-03-14', { planDone: true }, mixed(10)],
  ['2027-03-20', { due: 1 }, { kind: 'reviews', left: 1 }],
])('on %s, after %j, the chest needs %j', (day, facts, need) => expect(needFor(day, { ...nothing, ...facts })).toEqual(need));

test('24 stickers have different ids and names, and the first 8 have different shapes', () => {
  expect(stickers).toHaveLength(24);
  expect(new Set(stickers.map(({ id }) => id)).size).toBe(24);
  expect(new Set(stickers.map(({ name }) => name)).size).toBe(24);
  expect(new Set(stickers.slice(0, 8).map(({ shape }) => shape)).size).toBe(8);
  expect(stickers.every(({ id }) => id.length <= 40)).toBe(true); // the limit of the database
  expect(stickers.slice(0, 3).map(({ id, name }) => [id, name])).toEqual([
    ['star-lined', 'A star on lined paper'], ['heart-dotted', 'A heart on dotted paper'], ['flower-grid', 'A flower on grid paper'],
  ]);
});
