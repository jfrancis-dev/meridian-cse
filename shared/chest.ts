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
  /** The id of a treat that she has reached and not opened. Left out if there is none. */
  treat?: string;
  /** Every treat that she has opened, the newest first. Left out if there is none. */
  treats?: Treat[];
}

/** A present of its own beside the daily chest. It waits from its milestone on until she opens it. */
export interface Treat {
  title: string;
  body: string | null;
  /** In Manila, as YYYY-MM-DD. */
  openedOn: string;
}

/** How far she is. `streak` is her longest. */
export interface Reached {
  level: number;
  streak: number;
  /** Topic ids. */
  bosses: readonly string[];
  /** How many mocks she has finished. */
  mocks: number;
}

/** `level:10`, `streak:7`, `mock:1` or `boss:logic`. Any other text is never reached, also not that of `onlyOn`. */
export function isReached(milestone: string, { level, streak, mocks, bosses }: Reached): boolean {
  const [, kind, wanted] = /^(level|streak|mock):([1-9]\d{0,3})$/.exec(milestone) ?? [];
  if (kind) return (kind === 'level' ? level : kind === 'streak' ? streak : mocks) >= Number(wanted);
  return milestone.startsWith('boss:') && bosses.includes(milestone.slice('boss:'.length));
}

/** What a surprise has in the place of a milestone if only the chest of this day may hold it. */
export const onlyOn = (day: string) => `day:${day}`;

/** A chest holds a note if none of this many before it did. */
export const chestsBetweenNotes = 3;
