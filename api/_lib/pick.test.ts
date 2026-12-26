import { describe, expect, test } from 'vitest';
import {
  pickDiagnostic, pickMock, pickPractice, pickQuestions, type Candidate, type DiagnosticCandidate, type PracticeCandidate,
} from './pick.js';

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

describe('a practice', () => {
  const of = (skill: string, id: string, day: number | null = null, stimulusId: string | null = null): PracticeCandidate => ({
    ...q(id, day, stimulusId), skill,
  });
  const some = (skill: string, count: number, day: number | null = null) =>
    Array.from({ length: count }, (_, i) => of(skill, `${skill}-${i}`, day));
  const picked = (candidates: PracticeCandidate[], count: number, seed: number) =>
    pickPractice(candidates, ['weak1', 'weak2'], count, seeded(seed)).map((item) => item.question_id);
  const weakIn = (list: string[]) => list.filter((id) => id.startsWith('weak')).length;

  test.each([[1, 1], [3, 2], [10, 6], [20, 12], [50, 30]])('of %i has at least %i from the weakest skills', (count, least) => {
    const candidates = [...some('weak1', 30), ...some('weak2', 30), ...some('other', 200)];
    let [others, moreWeak] = [0, 0];
    for (const seed of seeds) {
      const list = picked(candidates, count, seed);
      expect(new Set(list).size).toBe(count);
      expect(weakIn(list)).toBeGreaterThanOrEqual(least);
      others += count - weakIn(list);
      moreWeak += weakIn(list) - least;
    }
    // The rest comes from all skills, weak ones too.
    if (count > 1) expect([others > 0, moreWeak > 0]).toEqual([true, true]);
  });

  test('takes never answered ones first and then the longest ago, inside each part', () => {
    const candidates = [
      ...some('weak1', 4), of('weak2', 'weak-day9', 9), of('weak2', 'weak-day1', 1), of('weak2', 'weak-day2', 2), ...some('other', 20),
    ];
    for (const seed of seeds) {
      const list = picked(candidates, 10, seed);
      // Four are new, so the weak part repeats two, although other skills still have new ones.
      expect(list.filter((id) => id.startsWith('weak')).sort()).toEqual(
        ['weak-day1', 'weak-day2', 'weak1-0', 'weak1-1', 'weak1-2', 'weak1-3'],
      );
    }
  });

  test('still has 10 when everything is answered, the longest ago first', () => {
    const days = (skill: string) => Array.from({ length: 20 }, (_, i) => of(skill, `${skill}-${i}`, i + 1));
    for (const seed of seeds) {
      const list = picked([...days('weak1'), ...days('other')], 10, seed);
      expect(new Set(list).size).toBe(10);
      for (let i = 0; i < 6; i++) expect(list).toContain(`weak1-${i}`);
      // The other four: the oldest of what is left is other-0 to other-3.
      for (let i = 0; i < 4; i++) expect(list).toContain(`other-${i}`);
    }
  });

  test('keeps a passage together, also if both parts took some of it, and cuts it to the exact size', () => {
    const passage = (name: string, count: number) =>
      Array.from({ length: count }, (_, i) => of(i % 2 ? 'other' : 'weak1', `${name}${i}`, null, name));
    const candidates = [...passage('p', 8), ...passage('t', 8), ...some('weak2', 2), ...some('other', 3)];
    let both = 0;
    for (const seed of seeds) {
      const list = picked(candidates, 10, seed);
      expect(list).toHaveLength(10);
      for (const name of ['p', 't']) {
        const places = list.flatMap((id, place) => (id.startsWith(name) ? [place] : []));
        if (places.length) expect(places.at(-1)! - places[0]!).toBe(places.length - 1);
        const odd = list.filter((id) => id.startsWith(name) && Number(id.slice(1)) % 2).length;
        if (odd && odd < places.length) both++;
      }
    }
    expect(both).toBeGreaterThan(0);
  });

  test('a weak pool of 2 gives 2 and 8 others, and a pool of 7 gives all 7 once', () => {
    for (const seed of seeds) {
      const list = picked([...some('weak1', 2), ...some('other', 30)], 10, seed);
      expect([list.length, new Set(list).size, weakIn(list)]).toEqual([10, 10, 2]);
      const all = [...some('weak1', 5), ...some('other', 2)];
      expect(picked(all, 10, seed).sort()).toEqual(all.map((c) => c.id).sort());
    }
    expect(picked([], 10, 1)).toEqual([]);
  });

  test('does not put the weakest skills first', () => {
    const candidates = [...some('weak1', 30), ...some('other', 60)];
    const first = seeds.filter((seed) => picked(candidates, 10, seed)[0]!.startsWith('weak')).length;
    expect(first).toBeLessThan(180);
  });
});

describe('the starting test', () => {
  const day = (n: number) => new Date(Date.UTC(2027, 0, n));
  /** `count` questions in 5 skills. Their difficulties are 1 to 5 in turn, and `size` of them share a passage. */
  const topic = (subtest: string, name: string, count: number, size = 1): DiagnosticCandidate[] =>
    Array.from({ length: count }, (_, i) => ({
      id: `${name}-${i}`, version: 1, subtest, topic: name, skill: `${name}-skill${i % 5}`, difficulty: (i % 5) + 1,
      stimulusId: size > 1 ? `${name}-passage${Math.floor(i / size)}` : null, lastAnsweredAt: null,
    }));
  const bank = [
    ...topic('verbal', 'v1', 40, 4), ...['v2', 'v3', 'v4', 'v5', 'v6'].flatMap((name) => topic('verbal', name, 30)),
    ...['n1', 'n2', 'n3'].flatMap((name) => topic('numerical', name, 30)),
    ...topic('analytical', 'a1', 40, 5), ...['a2', 'a3', 'a4'].flatMap((name) => topic('analytical', name, 30)),
    ...['g1', 'g2', 'g3', 'g4'].flatMap((name) => topic('general', name, 30)),
  ];
  const pick = (candidates: DiagnosticCandidate[], seed: number) => {
    const byId = new Map(candidates.map((c) => [c.id, c]));
    return pickDiagnostic(candidates, seeded(seed)).map((item) => byId.get(item.question_id)!);
  };
  const countBy = (list: DiagnosticCandidate[], keyOf: (q: DiagnosticCandidate) => string) => {
    const counts: Record<string, number> = {};
    for (const one of list) counts[keyOf(one)] = (counts[keyOf(one)] ?? 0) + 1;
    return counts;
  };
  const placesIn = (list: DiagnosticCandidate[], subtest: string) =>
    Object.values(countBy(list.filter((c) => c.subtest === subtest), (c) => c.topic)).sort((a, b) => b - a);

  test('has 10 from each subtest, spread over its topics, with 3 easy, 4 medium and 3 hard', () => {
    for (const seed of seeds) {
      const picked = pick(bank, seed);
      expect(new Set(picked).size).toBe(40);
      expect(placesIn(picked, 'verbal')).toEqual([2, 2, 2, 2, 1, 1]);
      expect(placesIn(picked, 'numerical')).toEqual([4, 3, 3]);
      expect(placesIn(picked, 'analytical')).toEqual([3, 3, 2, 2]);
      expect(placesIn(picked, 'general')).toEqual([3, 3, 2, 2]);
      for (const subtest of ['verbal', 'numerical', 'analytical', 'general'])
        expect(countBy(picked.filter((c) => c.subtest === subtest), (c) => (c.difficulty < 3 ? 'easy' : c.difficulty > 3 ? 'hard' : 'medium')))
          .toEqual({ easy: 3, medium: 4, hard: 3 });
    }
  });

  test('asks about one passage in a topic, with its questions next to each other', () => {
    for (const seed of seeds) {
      const picked = pick(bank, seed);
      for (const name of ['v1', 'a1']) {
        const places = picked.flatMap((c, place) => (c.topic === name ? [place] : []));
        expect(new Set(places.map((place) => picked[place]!.stimulusId)).size).toBe(1);
        expect(places.at(-1)! - places[0]!).toBe(places.length - 1);
      }
    }
  });

  test('mixes the subtests, so the first 10 are never from only one', () => {
    for (const seed of seeds) expect(new Set(pick(bank, seed).slice(0, 10).map((c) => c.subtest)).size).toBeGreaterThan(1);
  });

  test('prefers what she never answered, even if a passage or the levels then fit less well, and then the longest ago', () => {
    const seen = bank.map((c, i) => (c.topic === 'n1' || c.topic === 'v1' ? { ...c, lastAnsweredAt: day(1 + (i % 9)) } : c));
    const fresh = seen.map((c) => (['n1-0', 'n1-5', 'n1-10', 'n1-15', 'v1-0', 'v1-4'].includes(c.id) ? { ...c, lastAnsweredAt: null } : c));
    for (const seed of seeds)
      for (const c of pick(fresh, seed)) expect(c.lastAnsweredAt, c.id).toBeNull();
    // Every one answered, all of the same level and skill: only the time is left to decide.
    const old = topic('general', 'g1', 30).map((c, i) => ({ ...c, skill: 'one', difficulty: 3, lastAnsweredAt: day(30 - i) }));
    for (const seed of seeds)
      expect(pick(old, seed).map((c) => c.id).sort()).toEqual(old.slice(20).map((c) => c.id).sort());
  });

  test('asks about different skills, where nothing else decides', () => {
    // 10 places, 10 skills with 3 questions each, and every one new, of the same level and without a passage.
    const level = topic('general', 'g1', 30).map((c, i) => ({ ...c, skill: `skill${i % 10}`, difficulty: 3 }));
    for (const seed of seeds) expect(new Set(pick(level, seed).map((c) => c.skill)).size).toBe(10);
  });

  test('a dry topic leaves its places to the others, and a dry subtest gives fewer', () => {
    const dryTopic = [...bank.filter((c) => c.topic !== 'g1'), ...topic('general', 'g1', 1)];
    const drySubtest = [...bank.filter((c) => c.subtest !== 'numerical'), ...topic('numerical', 'n1', 4), ...topic('numerical', 'n2', 2)];
    for (const seed of seeds) {
      const picked = pick(dryTopic, seed);
      expect(picked).toHaveLength(40);
      expect(placesIn(picked, 'general')).toEqual([3, 3, 3, 1]);
      const fewer = pick(drySubtest, seed);
      expect(countBy(fewer, (c) => c.subtest)).toEqual({ verbal: 10, analytical: 10, general: 10, numerical: 6 });
      expect(new Set(fewer).size).toBe(36);
    }
    expect(pickDiagnostic([], seeded(1))).toEqual([]);
  });

  describe('and a mock', () => {
    const parts = [['general', 13], ['verbal', 13], ['analytical', 12], ['numerical', 12]].map(([subtest, places]) => ({
      subtest: subtest as string, places: places as number,
    }));
    const mock = (candidates: DiagnosticCandidate[], seed: number) => {
      const byId = new Map(candidates.map((c) => [c.id, c]));
      return pickMock(candidates, parts, seeded(seed)).map((item) => byId.get(item.question_id)!);
    };

    test('has its parts in their order and size, spread over topics and levels, with passages together', () => {
      for (const seed of seeds) {
        const picked = mock(bank, seed);
        expect(new Set(picked).size).toBe(50);
        expect(picked.map((c) => c.subtest)).toEqual(parts.flatMap(({ subtest, places }) => Array<string>(places).fill(subtest)));
        expect(placesIn(picked, 'general')).toEqual([4, 3, 3, 3]);
        expect(placesIn(picked, 'numerical')).toEqual([4, 4, 4]);
        for (const { subtest } of parts) {
          const levels = countBy(picked.filter((c) => c.subtest === subtest), (c) => (c.difficulty < 3 ? 'easy' : c.difficulty > 3 ? 'hard' : 'medium'));
          for (const [level, least] of [['easy', 3], ['medium', 4], ['hard', 3]] as const) expect(levels[level], level).toBeGreaterThanOrEqual(least);
        }
        for (const name of ['v1', 'a1']) {
          const places = picked.flatMap((c, place) => (c.topic === name ? [place] : []));
          expect(new Set(places.map((place) => picked[place]!.stimulusId)).size).toBe(1);
          expect(places.at(-1)! - places[0]!).toBe(places.length - 1);
        }
      }
    });

    test('prefers what she never answered, mixes the topics of a part, and has fewer if a subtest runs dry', () => {
      const seen = bank.map((c, i) => (i % 2 ? { ...c, lastAnsweredAt: day(1) } : c));
      for (const seed of seeds) for (const c of mock(seen, seed)) expect(c.lastAnsweredAt, c.id).toBeNull();
      expect(new Set(seeds.map((seed) => mock(bank, seed)[0]!.topic)).size).toBe(4);
      expect(mock([...bank.filter((c) => c.subtest !== 'numerical'), ...topic('numerical', 'n1', 5)], 1)).toHaveLength(43);
    });
  });
});
