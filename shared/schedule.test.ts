import { describe, expect, test } from 'vitest';
import { afterAnswer, afterBankChange, bankChange, replay, type ReviewEvent, type Schedule } from './schedule.js';

const day = '2027-01-05';
const learning = (streak: number, dueOn: string | null = day, masteredVersion: number | null = null): Schedule => ({
  state: 'learning', streak, dueOn, masteredVersion,
});
const mastered = (masteredVersion: number): Schedule => ({ state: 'mastered', streak: 4, dueOn: null, masteredVersion });
const retired = (streak: number, masteredVersion: number | null = null): Schedule => ({
  state: 'retired', streak, dueOn: null, masteredVersion,
});
const right = { correct: true, version: 2 };
const miss = { correct: false, version: 2 };

describe('an answer (the table in SPEC section 4)', () => {
  test.each<[string, Schedule | null, typeof right, Schedule | null]>([
    ['none, miss', null, miss, learning(0, '2027-01-06')],
    ['due review right, streak 1', learning(0), right, learning(1, '2027-01-08')],
    ['due review right, streak 2', learning(1), right, learning(2, '2027-01-12')],
    ['due review right, streak 3', learning(2), right, learning(3, '2027-01-19')],
    ['due review right, streak 4', learning(3), right, mastered(2)],
    ['learning, miss when due', learning(3), miss, learning(0, '2027-01-06')],
    ['learning, miss before it is due', learning(2, '2027-01-20'), miss, learning(0, '2027-01-06')],
    ['mastered, miss', mastered(2), miss, learning(0, '2027-01-06')],
    ['right before it is due', learning(2, '2027-01-06'), right, learning(2, '2027-01-06')],
    // Not in the table.
    ['none, right', null, right, null],
    ['mastered, right', mastered(1), right, mastered(1)],
    ['no date, right', learning(1, null), right, learning(1, null)],
    ['5 days late, counted from today', learning(1, '2026-12-31'), right, learning(2, '2027-01-12')],
    ['check review right', learning(3, day, 1), right, mastered(2)],
    ['check review missed: still mastered before a correction', learning(3, day, 1), miss, learning(0, '2027-01-06', 1)],
    ['a later review keeps that too', learning(0, day, 1), right, learning(1, '2027-01-08', 1)],
  ])('%s', (_name, before, answer, after) => expect(afterAnswer(before, answer, day)).toEqual(after));
});

describe('a change in the bank', () => {
  test.each<[string, Schedule, number | null, ReturnType<typeof bankChange>, Schedule | null]>([
    ['learning, hidden', learning(2, '2027-01-20', 1), null, 'hidden', retired(2, 1)],
    ['retired, live again', retired(2, 1), 5, 'restored', learning(2, day, 1)],
    ['mastered, new version', mastered(1), 2, 'corrected', learning(3, day, 1)],
    ['learning, new version', learning(2), 9, null, null],
    ['mastered, same version', mastered(2), 2, null, null],
    ['mastered, hidden', mastered(2), null, null, null],
    ['retired, still hidden', retired(2), null, null, null],
  ])('%s', (_name, before, live, kind, after) => {
    expect(bankChange(before, live)).toBe(kind);
    if (kind) expect(afterBankChange(before, kind, day)).toEqual(after);
  });
});

describe('March 12', () => {
  test.each<[string, string, Schedule | null, typeof right, Schedule]>([
    ['a miss on March 11', '2027-03-11', null, miss, learning(0, '2027-03-12')],
    ['right on March 5 at streak 2', '2027-03-05', learning(2, '2027-03-05'), right, learning(3, '2027-03-12')],
    ['right on March 12', '2027-03-12', learning(1, '2027-03-12'), right, learning(2, null)],
    ['right on March 12 at streak 3', '2027-03-12', learning(3, '2027-03-12'), right, mastered(2)],
    ['a miss on March 12', '2027-03-12', learning(3, '2027-03-12'), miss, learning(0, null)],
    ['an overdue review on March 13', '2027-03-13', learning(0, '2027-03-10'), right, learning(1, null)],
  ])('%s', (_name, today, before, answer, after) => expect(afterAnswer(before, answer, today)).toEqual(after));

  test('questions that come back or are corrected get no new date from then on', () => {
    expect(afterBankChange(retired(1), 'restored', '2027-03-11')).toEqual(learning(1, '2027-03-11'));
    expect(afterBankChange(retired(1), 'restored', '2027-03-12')).toEqual(learning(1, null));
    expect(afterBankChange(mastered(1), 'corrected', '2027-03-12')).toEqual(learning(3, null, 1));
  });
});

describe('replay', () => {
  const answer = (at: string, correct: boolean, version = 1): ReviewEvent => ({ at: new Date(at), kind: 'answer', correct, version });
  const change = (at: string, kind: 'hidden' | 'restored' | 'corrected'): ReviewEvent => ({ at: new Date(at), kind });
  const cycle = [
    answer('2027-01-05T02:00:00Z', false), answer('2027-01-06T02:00:00Z', true), answer('2027-01-09T02:00:00Z', true),
    answer('2027-01-16T02:00:00Z', true), answer('2027-01-30T02:00:00Z', true),
  ];

  test('sorts by time, and starts at the first miss', () => {
    expect(replay([])).toBeNull();
    expect(replay([answer('2027-01-01T00:00:00Z', true)])).toBeNull();
    expect(replay([answer('2027-01-01T00:00:00Z', true), ...cycle])).toEqual(mastered(1));
    expect(replay([...cycle].reverse())).toEqual(mastered(1));
    expect(replay(cycle.slice(0, 3))).toEqual(learning(2, '2027-01-16'));
  });

  test('uses the day in Manila: 23:59 is still early, 00:00 is due', () => {
    const missed = answer('2027-01-05T02:00:00Z', false);
    expect(replay([missed, answer('2027-01-05T15:59:59.999Z', true)])).toEqual(learning(0, '2027-01-06'));
    expect(replay([missed, answer('2027-01-05T16:00:00Z', true)])).toEqual(learning(1, '2027-01-09'));
    expect(replay([answer('2027-01-05T15:59:59.999Z', false)])).toEqual(learning(0, '2027-01-06'));
    expect(replay([answer('2027-01-05T16:00:00Z', false)])).toEqual(learning(0, '2027-01-07'));
  });

  test('applies a bank change before an answer at the same time', () => {
    const at = '2027-02-10T02:00:00Z';
    expect(replay([...cycle, answer(at, true, 2), change(at, 'corrected')])).toEqual(mastered(2));
    expect(replay([...cycle.slice(0, 2), change('2027-01-07T02:00:00Z', 'hidden')])).toEqual(retired(1));
    expect(replay([...cycle.slice(0, 2), change(at, 'restored'), change('2027-01-07T02:00:00Z', 'hidden')])).toEqual(
      learning(1, '2027-02-10'),
    );
  });

  test('tells about each answer, in order, with the schedule before and after it', () => {
    const told: [string, Schedule | null, Schedule | null][] = [];
    const early = answer('2027-01-01T00:00:00Z', true);
    const corrected = change('2027-02-10T02:00:00Z', 'corrected');
    const events = [answer('2027-02-10T02:00:00Z', true, 2), corrected, ...cycle, early];
    const result = replay(events, (event, before, after) => told.push([event.at.toISOString().slice(0, 10), before, after]));
    expect(told).toEqual([
      ['2027-01-01', null, null],
      ['2027-01-05', null, learning(0, '2027-01-06')],
      ['2027-01-06', learning(0, '2027-01-06'), learning(1, '2027-01-09')],
      ['2027-01-09', learning(1, '2027-01-09'), learning(2, '2027-01-16')],
      ['2027-01-16', learning(2, '2027-01-16'), learning(3, '2027-01-30')],
      ['2027-01-30', learning(3, '2027-01-30'), mastered(1)],
      ['2027-02-10', learning(3, '2027-02-10', 1), mastered(2)], // the change in the bank came first
    ]);
    expect(result).toEqual(replay(events));
  });

  test('does not change the list it gets', () => {
    const events = [...cycle].reverse();
    replay(events);
    expect(events).toEqual([...cycle].reverse());
  });
});
