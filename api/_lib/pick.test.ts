import { describe, expect, test } from 'vitest';
import { pickQuestions, type Candidate } from './pick.js';

/** Repeatable random numbers (mulberry32). */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `day` is the day she answered it, or null for never. */
const q = (id: string, day: number | null = null, stimulusId: string | null = null): Candidate => ({
  id, version: 1, stimulusId, lastAnsweredAt: day === null ? null : new Date(Date.UTC(2027, 0, day)),
});
const many = (count: number, make: (i: number) => Candidate) => Array.from({ length: count }, (_, i) => make(i));
const ids = (candidates: Candidate[], count: number, seed: number) =>
  pickQuestions(candidates, count, seeded(seed)).map((item) => item.question_id);

/** Each rule must hold for every shuffle, so each test tries many. */
const seeds = Array.from({ length: 200 }, (_, i) => i);

describe('picking', () => {
  test('never answered comes first, then answered longest ago', () => {
    const candidates = [q('day3', 3), q('new1'), q('day1', 1), q('new2'), q('day2', 2)];
    for (const seed of seeds) {
      const picked = ids(candidates, 5, seed);
      expect(picked.slice(0, 2).sort()).toEqual(['new1', 'new2']);
      expect(picked.slice(2)).toEqual(['day1', 'day2', 'day3']);
      expect(ids(candidates, 3, seed)).toContain('day1');
    }
  });

  test('a passage waits its turn by its oldest answer', () => {
    const candidates = [q('a', 5, 'p'), q('b', 1, 'p'), q('c', 2), q('d', 3)];
    for (const seed of seeds) {
      const picked = ids(candidates, 4, seed);
      expect(picked.slice(0, 2).sort()).toEqual(['a', 'b']);
      expect(picked.slice(2)).toEqual(['c', 'd']);
    }
  });

  test('an answered question does not come early because its passage has new ones', () => {
    const candidates = [q('new', null, 'p'), q('answered', 9, 'p'), q('other'), q('old', 1)];
    for (const seed of seeds) expect(ids(candidates, 3, seed).sort()).toEqual(['new', 'old', 'other']);
  });

  test('questions about the same passage are next to each other, new and answered ones too', () => {
    const candidates = [
      ...many(4, (i) => q(`p${i}`, i < 2 ? null : 9, 'p')), ...many(4, (i) => q(`t${i}`, null, 't')), ...many(6, (i) => q(`s${i}`)),
    ];
    for (const seed of seeds) {
      const picked = ids(candidates, 14, seed);
      for (const name of ['p', 't']) {
        const places = picked.flatMap((id, place) => (id.startsWith(name) ? [place] : []));
        expect(places).toHaveLength(4);
        expect(places[3]! - places[0]!).toBe(3);
      }
    }
  });

  test('a passage with many questions comes first as often as a single question does', () => {
    const candidates = [...many(5, (i) => q(`p${i}`, null, 'p')), ...many(5, (i) => q(`s${i}`))];
    const random = seeded(3);
    const first: Record<string, number> = {};
    for (let i = 0; i < 6000; i++) {
      const { question_id } = pickQuestions(candidates, 1, random)[0]!;
      first[question_id] = (first[question_id] ?? 0) + 1;
    }
    // Six groups with 1000 each on average. The passage shares its turns between its five questions.
    const passage = many(5, (i) => q(`p${i}`)).map(({ id }) => first[id]!);
    const total = passage.reduce((sum, n) => sum + n, 0);
    for (const count of [total, ...many(5, (i) => q(`s${i}`)).map(({ id }) => first[id]!)]) {
      expect(count).toBeGreaterThan(850);
      expect(count).toBeLessThan(1150);
    }
    for (const count of passage) expect(count).toBeGreaterThan(130);
  });

  test('the size is exact, even if it cuts a passage, or everything if there are fewer; nothing repeats', () => {
    const candidates = [...many(7, (i) => q(`p${i}`, null, 'p')), ...many(7, (i) => q(`t${i}`, null, 't'))];
    for (const seed of seeds) {
      const picked = ids(candidates, 10, seed);
      expect(picked).toHaveLength(10);
      expect(new Set(picked).size).toBe(10);
    }
    expect(ids(candidates, 50, 1).sort()).toEqual(candidates.map((c) => c.id).sort());
    expect(ids([], 10, 1)).toEqual([]);
  });

  test('each question keeps its own version, and the choice differs between sessions', () => {
    const candidates = many(100, (i) => ({ ...q(`${i}`), version: i }));
    for (const item of pickQuestions(candidates, 100, seeded(1))) expect(item.version).toBe(Number(item.question_id));
    expect(ids(candidates, 10, 1)).not.toEqual(ids(candidates, 10, 2));
  });
});

test('every option order holds each position once, and each comes first about equally often', () => {
  const first = [0, 0, 0, 0];
  for (const { order } of pickQuestions(many(4000, (i) => q(`${i}`)), 4000, seeded(7))) {
    expect([...order].sort()).toEqual([1, 2, 3, 4]);
    first[order[0]! - 1]!++;
  }
  for (const count of first) {
    expect(count).toBeGreaterThan(800);
    expect(count).toBeLessThan(1200);
  }
});
