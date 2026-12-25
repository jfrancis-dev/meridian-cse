export interface Candidate {
  id: string;
  version: number;
  stimulusId: string | null;
  lastAnsweredAt: Date | null;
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
  const groups = groupBy(candidates, (q) =>
    q.stimulusId === null ? q.id : `${q.stimulusId} ${q.lastAnsweredAt ? 'answered' : 'new'}`,
  );
  // Shuffles whole groups, so a passage with many questions is not more likely to come early.
  const shuffled = shuffle(groups, random).map((group) => shuffle(group, random));
  // The sort is stable, so groups with the same time stay shuffled.
  const picked = shuffled.sort((a, b) => oldest(a) - oldest(b)).flat().slice(0, count);
  // New and answered questions about one passage were two groups until here.
  return groupBy(picked, (q) => q.stimulusId ?? q.id)
    .flat()
    .map((q) => ({ question_id: q.id, version: q.version, order: shuffle([1, 2, 3, 4], random) }));
}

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
