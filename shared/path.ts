// The Path and its topic bosses (SPEC section 12). Without Zod, because the web reads the numbers from here.

export const bossSize = 10;
/** So many right answers win. */
export const bossHits = 8;
/** So many answers in a topic open its boss, once its lesson is done. */
export const bossAnswers = 20;

export type BossState = 'beaten' | 'open' | 'waiting' | 'none' | 'ready' | 'closed';

export interface PathTopic {
  id: string;
  name: string;
  /** Questions that can be practised now. */
  live: number;
  /** Over all time. */
  answers: number;
  boss: BossState;
  /** The lesson that she still needs for the boss. */
  lesson: { slug: string; title: string } | null;
  /** Her boss that is not finished. */
  open: { id: string; answered: number; total: number } | null;
}

export interface PathReply {
  /** The id of the topic to go on with, or null if no boss waits for her. */
  next: string | null;
  subtests: { id: string; name: string; topics: PathTopic[] }[];
}

export interface BossFacts {
  /** She was paid for a win. */
  beaten: boolean;
  /** Her newest try. `finishedOn` is a day in Manila, or null while it is open. */
  newest: { finishedOn: string | null; answered: number } | null;
  today: string;
  live: number;
  answers: number;
  /** The topic has a lesson, and she has finished none of its lessons. */
  needsLesson: boolean;
}

/** The first one that applies. */
export function bossState({ beaten, newest, today, live, answers, needsLesson }: BossFacts): BossState {
  if (beaten) return 'beaten';
  if (newest && newest.finishedOn === null) return 'open';
  // A try with a withdrawn question doesn't count, so it needs no wait.
  if (newest?.finishedOn === today && newest.answered >= bossSize) return 'waiting';
  if (live < bossSize) return 'none';
  // Once tried it stays ready, also when the topic gets a lesson later.
  return newest || (answers >= bossAnswers && !needsLesson) ? 'ready' : 'closed';
}

/** A boss that she has begun comes first, then the first topic whose boss still waits for her. */
export function nextTopic(topics: Pick<PathTopic, 'id' | 'boss'>[]): string | null {
  const next = topics.find(({ boss }) => boss === 'open') ?? topics.find(({ boss }) => boss === 'ready' || boss === 'closed');
  return next?.id ?? null;
}
