// The rules of a mock exam (SPEC section 13). Without Zod, because the web reads this file too.

export const mockSize = 50;

/** The pace of the real exam: 150 questions in 3 hours and 10 minutes. */
export const mockMinutes = (count: number) => Math.round((count * 190) / 150);

/** How long after the deadline a change still counts, for one that was on its way. */
export const graceMs = 30_000;

/** Equal parts for each subtest. The first ones get the rest. */
export const placesOf = (count: number, subtests: number) =>
  Array.from({ length: subtests }, (_, i) => Math.floor(count / subtests) + (i < count % subtests ? 1 : 0));

/** What she has done with a question so far. */
export interface DraftEntry {
  chosen: 1 | 2 | 3 | 4 | null;
  flagged: boolean;
  /** Her total time on the question. */
  ms: number;
  /** When she last changed it. It only puts changes in order, and never decides whether one is too late. */
  at: string;
}

/** A field that is left out keeps its value. */
export interface DraftChange {
  chosen?: 1 | 2 | 3 | 4 | undefined;
  flagged?: boolean | undefined;
  ms: number;
  at: string;
}

/** The entry after a change. One that isn't newer changes nothing, so repeats and late requests do no harm. */
export function merge(entry: DraftEntry | undefined, { chosen, flagged, ms, at }: DraftChange, now: Date): DraftEntry {
  const time = Math.min(Date.parse(at), now.getTime());
  if (entry && time <= Date.parse(entry.at)) return entry;
  return {
    chosen: chosen ?? entry?.chosen ?? null,
    flagged: flagged ?? entry?.flagged ?? false,
    ms: Math.max(ms, entry?.ms ?? 0),
    at: new Date(time).toISOString(),
  };
}
