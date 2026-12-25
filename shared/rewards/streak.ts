// Days in a row with enough answers, and the rest days that a week covers (PLAN section 8, "Streak").
import { addDays } from '../dates.js';

/** So many answers in a day, right or wrong, make it count. */
export const answersPerDay = 5;
const restDaysPerWeek = 2;

export interface Streak {
  /** Only days that count, not the rest days between them. */
  days: number;
  /** The best ever, this one included. */
  longest: number;
  /** Covered rest days since her last day that counts, without today. */
  rested: number;
}

const isMonday = (date: string) => new Date(date).getUTCDay() === 1;

/** `counted` has the days that count, sorted. All dates are YYYY-MM-DD in Manila, and none is after today. */
export function streakOf(counted: string[], today: string): Streak {
  const counts = new Set(counted);
  let [days, longest, rested, missedThisWeek] = [0, 0, 0, 0];
  for (let day = counted[0] ?? today; day <= today; day = addDays(day, 1)) {
    if (isMonday(day)) missedThisWeek = 0;
    if (counts.has(day)) {
      if (days === 0) missedThisWeek = 0; // the days before a streak began are not missed
      days++;
      rested = 0;
      longest = Math.max(longest, days);
    } else if (days > 0 && day < today) {
      if (++missedThisWeek > restDaysPerWeek) days = rested = 0;
      else rested++;
    }
  }
  return { days, longest, rested };
}
