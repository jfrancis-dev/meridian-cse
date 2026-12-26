// How she is doing in each topic and skill (SPEC section 11). Without Zod, because the web reads the constants from here.

/** Only so many of her newest answers count, so that old misses fade. */
export const recentAnswers = 20;
/** Fewer than this say nothing yet, so she sees no result. */
export const enoughAnswers = 10;

/** Her newest answers: how many (at most `recentAnswers`), how many of them were right, and how long she usually takes. */
export interface Lately {
  of: number;
  right: number;
  seconds: number;
}

export interface Counted {
  id: string;
  name: string;
  /** Over all time. */
  answers: number;
  /** Null below `enoughAnswers`. */
  lately: Lately | null;
}

export interface TopicProgress extends Counted {
  /** Questions that can be practised now. */
  live: number;
  /** She was wrong at least once, so her notebook has something about this topic. */
  missed: boolean;
  skills: Counted[];
}

export interface Progress {
  answers: number;
  /** The id of the topic to practise next, or null if none has enough answers. */
  next: string | null;
  subtests: { id: string; name: string; topics: TopicProgress[] }[];
}

/** The topic with the lowest share of right answers, of those that can be practised. The first one wins a tie. */
export function nextTopic(topics: Pick<TopicProgress, 'id' | 'live' | 'lately'>[]): string | null {
  let next: { id: string; share: number } | null = null;
  for (const { id, live, lately } of topics) {
    if (live === 0 || !lately) continue;
    const share = lately.right / lately.of;
    if (!next || share < next.share) next = { id, share };
  }
  return next?.id ?? null;
}
