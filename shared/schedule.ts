// When a missed question comes back (SPEC section 4). Pure rules: the caller gives the date in Manila.
import { addDays, manilaToday } from './dates.js';

export interface Schedule {
  state: 'learning' | 'mastered' | 'retired';
  /** Correct reviews in a row. */
  streak: number;
  /** A review is due from this date on. Null: nothing is planned. */
  dueOn: string | null;
  /** The version she mastered. With `learning`, she mastered it before a correction. */
  masteredVersion: number | null;
}

/** What the question bank did to a mistake. */
export type BankChange = 'hidden' | 'restored' | 'corrected';

/** Two days before the exam. From this day on, nothing new is planned. */
const lastReviewDay = '2027-03-12';
/** Days until the next review, by the new streak. One more correct review means mastered. */
const daysAfter = [1, 3, 7, 14];

function dueIn(days: number, today: string): string | null {
  if (today >= lastReviewDay) return null;
  const day = addDays(today, days);
  return day < lastReviewDay ? day : lastReviewDay;
}

/** Her schedule after an answer to this version. Null: she never missed the question. */
export function afterAnswer(
  before: Schedule | null,
  { correct, version }: { correct: boolean; version: number },
  today: string,
): Schedule | null {
  if (!correct)
    return {
      state: 'learning',
      streak: 0,
      dueOn: dueIn(daysAfter[0]!, today),
      masteredVersion: before && before.state !== 'mastered' ? before.masteredVersion : null,
    };
  // Only the date decides, so a right answer in a practice counts too, but never before the review is due.
  if (!before || before.dueOn === null || before.dueOn > today) return before;
  const streak = before.streak + 1;
  return streak < daysAfter.length
    ? { ...before, streak, dueOn: dueIn(daysAfter[streak]!, today) }
    : { state: 'mastered', streak, dueOn: null, masteredVersion: version };
}

/** The change that her schedule does not know about yet. `liveVersion` is null while the question is hidden. */
export function bankChange(before: Schedule, liveVersion: number | null): BankChange | null {
  if (before.state === 'learning') return liveVersion === null ? 'hidden' : null;
  if (liveVersion === null) return null;
  if (before.state === 'retired') return 'restored';
  return liveVersion > (before.masteredVersion ?? 0) ? 'corrected' : null;
}

export function afterBankChange(before: Schedule, kind: BankChange, today: string): Schedule {
  if (kind === 'hidden') return { ...before, state: 'retired', dueOn: null };
  // Mastered needs one check review of the new version.
  return { ...before, state: 'learning', streak: kind === 'corrected' ? 3 : before.streak, dueOn: dueIn(0, today) };
}

export type ReviewEvent = { at: Date } & (
  | { kind: 'answer'; correct: boolean; version: number }
  | { kind: BankChange }
);

/**
 * Works out the schedule of one question again from everything that happened to it.
 * `onAnswer` gets each answer, in order, with the schedule right before and after it.
 */
export function replay(
  events: ReviewEvent[],
  onAnswer?: (event: ReviewEvent & { kind: 'answer' }, before: Schedule | null, after: Schedule | null) => void,
): Schedule | null {
  const answersLast = (event: ReviewEvent) => (event.kind === 'answer' ? 1 : 0);
  const inOrder = [...events].sort((a, b) => a.at.getTime() - b.at.getTime() || answersLast(a) - answersLast(b));
  let schedule: Schedule | null = null;
  for (const event of inOrder) {
    const today = manilaToday(event.at);
    if (event.kind === 'answer') {
      const before: Schedule | null = schedule;
      schedule = afterAnswer(before, event, today);
      onAnswer?.(event, before, schedule);
    } else if (schedule) schedule = afterBankChange(schedule, event.kind, today);
  }
  return schedule;
}
