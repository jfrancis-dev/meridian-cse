import { describe, expect, test } from 'vitest';
import { nextTopic } from './progress.js';

const topic = (id: string, right: number, of: number, live = 5) => ({ id, live, lately: { of, right, seconds: 40 } });
const tooFew = (id: string) => ({ id, live: 5, lately: null });

describe('the topic to practise next', () => {
  test('has the lowest share of right answers, not the fewest', () => {
    expect(nextTopic([topic('a', 12, 20), topic('b', 6, 10), topic('c', 11, 20), topic('d', 8, 10)])).toBe('c');
    expect(nextTopic([topic('a', 7, 10), topic('b', 9, 20)])).toBe('b');
  });

  test('is the first one in the order of the bank if two are equal', () => {
    expect(nextTopic([topic('a', 20, 20), topic('b', 5, 10), topic('c', 10, 20), topic('d', 6, 12)])).toBe('b');
  });

  test('is the lowest one also if everything is right, or nothing', () => {
    expect(nextTopic([topic('a', 10, 10), topic('b', 20, 20)])).toBe('a');
    expect(nextTopic([topic('a', 1, 20), topic('b', 0, 10)])).toBe('b');
  });

  test('never is one without live questions, or with too few answers', () => {
    expect(nextTopic([topic('gone', 0, 20, 0), tooFew('new'), topic('a', 19, 20)])).toBe('a');
    expect(nextTopic([topic('gone', 0, 20, 0), tooFew('new')])).toBeNull();
    expect(nextTopic([])).toBeNull();
  });
});
