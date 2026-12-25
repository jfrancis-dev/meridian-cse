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
