// Her level, SG 1 to SG 33, from her XP (PLAN section 8, "Levels").
const highest = 33;

export interface Level {
  level: number;
  /** The XP where this level starts, and where the next one does. There is none after the highest. */
  from: number;
  next: number | null;
}

export function levelAt(xp: number): Level {
  const level = Math.min(highest, 1 + Math.floor(Math.sqrt(xp / 25)));
  return { level, from: 25 * (level - 1) ** 2, next: level < highest ? 25 * level ** 2 : null };
}
