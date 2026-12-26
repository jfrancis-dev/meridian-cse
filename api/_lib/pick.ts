export interface Candidate {
  id: string;
  version: number;
  stimulusId: string | null;
  lastAnsweredAt: Date | null;
}

/** A question for a practice, which prefers some skills. */
export interface PracticeCandidate extends Candidate {
  skill: string;
}

/** A question for the starting test, a boss or a mock, which ask a bit of everything. */
export interface DiagnosticCandidate extends PracticeCandidate {
  topic: string;
  subtest: string;
  /** 1 to 5. */
  difficulty: number;
}

/** One question of a session, as saved in `learner.sessions.items`. */
export interface Item {
  question_id: string;
  version: number;
  /** Option positions, in the order she sees them. */
  order: number[];
}

/** Never answered first, then answered longest ago. Questions about the same passage or table stay together. */
export function pickQuestions(candidates: Candidate[], count: number, random: () => number): Item[] {
  return arrange(choose(candidates, count, random), random);
}

/**
 * 60% from her weakest skills, the rest from all of them (SPEC section 10). What the weak part lacks, the rest makes
 * up. The groups are shuffled, so nothing shows which part a question comes from.
 */
export function pickPractice(candidates: PracticeCandidate[], weakest: string[], count: number, random: () => number): Item[] {
  const weak = choose(candidates.filter((q) => weakest.includes(q.skill)), Math.round(count * 0.6), random);
  const rest = choose(candidates.filter((q) => !weak.includes(q)), count - weak.length, random);
  return arrange(shuffle(byStimulus([...weak, ...rest]), random).flat(), random);
}

/**
 * The starting test: 10 from each subtest, mixed, so that a part of it has already measured a bit of everything. Also a
 * boss, whose candidates all have the same topic: 10 of them.
 */
export function pickDiagnostic(candidates: DiagnosticCandidate[], random: () => number): Item[] {
  const picked = groupBy(candidates, (q) => q.subtest).flatMap((subtest) => pickSubtest(subtest, 10, random));
  return arrange(shuffle(byStimulus(picked), random).flat(), random);
}

/** A mock exam: these parts one after the other, each mixed inside. A part has fewer if its subtest runs dry. */
export function pickMock(
  candidates: DiagnosticCandidate[], parts: { subtest: string; places: number }[], random: () => number,
): Item[] {
  return parts.flatMap(({ subtest, places }) => {
    const picked = pickSubtest(candidates.filter((q) => q.subtest === subtest), places, random);
    return arrange(shuffle(byStimulus(picked), random).flat(), random);
  });
}

const level = ({ difficulty }: DiagnosticCandidate) => (difficulty <= 2 ? 'easy' : difficulty === 3 ? 'medium' : 'hard');

/** `count` questions, spread over the topics, the levels and the skills. Fewer if the subtest runs dry. */
function pickSubtest(candidates: DiagnosticCandidate[], count: number, random: () => number): DiagnosticCandidate[] {
  const topics = shuffle(groupBy(candidates, (q) => q.topic), random).map((group) => ({
    left: shuffle(group, random),
    places: 0,
    shares: byStimulus(group).some((same) => same.length > 1),
  }));
  let places = Math.min(count, candidates.length);
  while (places > 0)
    for (const topic of topics)
      if (places > 0 && topic.places < topic.left.length) {
        topic.places++;
        places--;
      }

  const room = { easy: Math.round(count * 0.3), medium: Math.round(count * 0.4), hard: Math.round(count * 0.3) };
  const picked: DiagnosticCandidate[] = [];
  // Topics with a passage or table for several questions come first, so that the others can balance the levels.
  for (const topic of topics.sort((a, b) => Number(b.shares) - Number(a.shares))) {
    const stimuli = new Set<string>();
    for (; topic.places > 0; topic.places--) {
      // The first difference decides, and lower is better.
      const rank = (q: DiagnosticCandidate) => [
        q.lastAnsweredAt ? 1 : 0,
        q.stimulusId !== null && stimuli.has(q.stimulusId) ? 0 : 1,
        room[level(q)] > 0 ? 0 : 1,
        picked.some((p) => p.skill === q.skill) ? 1 : 0,
        q.lastAnsweredAt?.getTime() ?? 0,
      ];
      const best = topic.left.map((q) => ({ q, rank: rank(q) })).reduce((a, b) => (isLower(b.rank, a.rank) ? b : a)).q;
      topic.left = topic.left.filter((q) => q !== best);
      picked.push(best);
      room[level(best)]--;
      if (best.stimulusId !== null) stimuli.add(best.stimulusId);
    }
  }
  return picked;
}

function isLower(a: number[], b: number[]): boolean {
  const first = a.findIndex((n, i) => n !== b[i]);
  return first >= 0 && a[first]! < b[first]!;
}

function choose<T extends Candidate>(candidates: T[], count: number, random: () => number): T[] {
  const groups = groupBy(candidates, (q) =>
    q.stimulusId === null ? q.id : `${q.stimulusId} ${q.lastAnsweredAt ? 'answered' : 'new'}`,
  );
  // Shuffles whole groups, so a passage with many questions is not more likely to come early.
  const shuffled = shuffle(groups, random).map((group) => shuffle(group, random));
  // The sort is stable, so groups with the same time stay shuffled.
  return shuffled.sort((a, b) => oldest(a) - oldest(b)).flat().slice(0, count);
}

/** Puts questions about the same passage or table together, and shuffles the options. */
function arrange(picked: Candidate[], random: () => number): Item[] {
  return byStimulus(picked)
    .flat()
    .map((q) => ({ question_id: q.id, version: q.version, order: shuffle([1, 2, 3, 4], random) }));
}

const byStimulus = <T extends Candidate>(list: T[]) => groupBy(list, (q) => q.stimulusId ?? q.id);

/** Never answered counts as time 0. */
const oldest = (group: Candidate[]) => Math.min(...group.map((q) => q.lastAnsweredAt?.getTime() ?? 0));

/** Groups come in the order of their first member. */
function groupBy<T>(list: T[], keyOf: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const group = groups.get(keyOf(item));
    if (group) group.push(item);
    else groups.set(keyOf(item), [item]);
  }
  return [...groups.values()];
}

/** Fisher-Yates: every order is equally likely. */
function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}
