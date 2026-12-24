// "Today" is always the date in Manila, worked out on the server (SPEC section 4).
const manila = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The date in Manila as YYYY-MM-DD. */
export function manilaToday(now: Date = new Date()): string {
  return manila.format(now);
}

/** Whole days from one YYYY-MM-DD date to another. Negative if `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
