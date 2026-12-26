// The chest of the day (PLAN section 8, "Chests"). Without Zod, because the web reads it at run time.

/** The ids are saved in the database, so they are permanent. */
const papers = [
  { id: 'lined', name: 'lined paper' },
  { id: 'dotted', name: 'dotted paper' },
  { id: 'grid', name: 'grid paper' },
] as const;
const shapes = [
  { id: 'star', name: 'A star' },
  { id: 'heart', name: 'A heart' },
  { id: 'flower', name: 'A flower' },
  { id: 'moon', name: 'A moon' },
  { id: 'leaf', name: 'A leaf' },
  { id: 'cup', name: 'A warm cup' },
  { id: 'cat', name: 'A cat' },
  { id: 'plane', name: 'A paper plane' },
] as const;
export type Paper = (typeof papers)[number]['id'];
export type Shape = (typeof shapes)[number]['id'];

export interface Sticker {
  /** Such as `star-lined`. */
  id: string;
  name: string;
  shape: Shape;
  paper: Paper;
}

/** In the order she gets them: all shapes, then all again on the next paper. */
export const stickers: readonly Sticker[] = papers.flatMap((_, round) =>
  shapes.map((shape, i) => {
    const paper = papers[(i + round) % papers.length]!;
    return { id: `${shape.id}-${paper.id}`, name: `${shape.name} on ${paper.name}`, shape: shape.id, paper: paper.id };
  }),
);

export type SurpriseKind = 'note' | 'treat' | 'theme' | 'sticker';

/** What the server says about her chests. */
export interface ChestState {
  /** The chest of today waits for her. */
  ready: boolean;
  /** Her newest open chest, or null if she never had one. */
  last: {
    /** In Manila, as YYYY-MM-DD. */
    day: string;
    kind: SurpriseKind;
    title: string;
    body: string | null;
    /** The id of a sticker of the app, if no surprise was left. */
    sticker: string | null;
    /** What she did that day: the titles of the lessons she finished, due reviews answered right, mistakes mastered. */
    recap: { lessons: string[]; reviews: number; mastered: number };
  } | null;
}

/** How far she is. `streak` is her longest. */
export interface Reached {
  level: number;
  streak: number;
  /** Topic ids. */
  bosses: readonly string[];
}

/** `level:10`, `streak:7` or `boss:logic`. Any other text is never reached. */
export function isReached(milestone: string, { level, streak, bosses }: Reached): boolean {
  const [, kind, wanted] = /^(level|streak):([1-9]\d{0,3})$/.exec(milestone) ?? [];
  if (kind) return (kind === 'level' ? level : streak) >= Number(wanted);
  return milestone.startsWith('boss:') && bosses.includes(milestone.slice('boss:'.length));
}
