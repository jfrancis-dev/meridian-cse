import type pg from 'pg';
import { chestsBetweenNotes, isReached, onlyOn, stickers, type ChestState, type Reached, type Treat } from '../../../shared/chest.js';
import { manilaToday } from '../../../shared/dates.js';
import { lessons } from '../../../shared/lessons.js';
import { AppError } from '../errors.js';
import { planOf } from '../today.js';

export type LoadReached = (tx: pg.PoolClient, userId: string, now: Date) => Promise<Pick<Reached, 'level' | 'streak'>>;

type Last = NonNullable<ChestState['last']>;

/** A surprise that opens at a milestone, and never in a chest of the day. */
const isTreat = `milestone is not null and milestone not like '${onlyOn('%')}'`;

/** What earns the chest of the day: her finished plan. */
const isEarned = async (tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date) =>
  (await planOf(tx, userId, dailyMinutes, now)).left === 0;

/** Nothing in it tells of a surprise that she can't open yet. */
export async function loadChest(
  tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date, load?: LoadReached,
): Promise<ChestState> {
  const last = await newestChest(tx, userId);
  const [treat] = await reachedTreats(tx, userId, now, load);
  const treats = await openedTreats(tx, userId);
  return {
    ready: last?.day !== manilaToday(now) && (await isEarned(tx, userId, dailyMinutes, now)),
    last,
    ...(treat && { treat }),
    ...(treats.length > 0 && { treats }),
  };
}

/** Opens the chest of today if she earned it. A repeat changes nothing and returns the same chest. */
export async function openChest(
  tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date, load?: LoadReached,
): Promise<ChestState> {
  await oneAtATime(tx, userId);
  const state = await loadChest(tx, userId, dailyMinutes, now, load);
  if (!state.ready) return state;

  const today = manilaToday(now);
  const surprise = await chooseSurprise(tx, userId, today);
  if (surprise) await markOpened(tx, userId, surprise, now);
  await tx.query('insert into learner.chests (user_id, day, surprise_id, sticker, opened_at) values ($1, $2, $3, $4, $5)', [
    userId, today, surprise, surprise ? null : await nextSticker(tx, userId), now,
  ]);
  return { ...state, ready: false, last: await newestChest(tx, userId) };
}

/** Opens a treat that she has reached. It uses up no chest. A repeat changes nothing. */
export async function openTreat(
  tx: pg.PoolClient, userId: string, dailyMinutes: number, id: string, now: Date, load?: LoadReached,
): Promise<ChestState> {
  await oneAtATime(tx, userId);
  const { rowCount: opened } = await tx.query(
    `select 1 from learner.surprises where user_id = $1 and id = $2 and opened_at is not null and ${isTreat}`,
    [userId, id],
  );
  if (!opened) {
    // Whether it doesn't exist or isn't reached: the reply is the same.
    if (!(await reachedTreats(tx, userId, now, load)).includes(id.toLowerCase())) throw new AppError('not_found');
    await markOpened(tx, userId, id, now);
  }
  return loadChest(tx, userId, dailyMinutes, now, load);
}

/** One request at a time, whichever device sends it. The queries after it see what the one before has saved. */
const oneAtATime = (tx: pg.PoolClient, userId: string) =>
  tx.query('select 1 from learner.members where user_id = $1 for no key update', [userId]);

const markOpened = (tx: pg.PoolClient, userId: string, id: string, now: Date) =>
  tx.query('update learner.surprises set opened_at = $3 where user_id = $1 and id = $2', [userId, id, now]);

/** The treats that wait for her, in the order of their ids. */
async function reachedTreats(tx: pg.PoolClient, userId: string, now: Date, load?: LoadReached): Promise<string[]> {
  const { rows } = await tx.query<{ id: string; milestone: string }>(
    `select id, milestone from learner.surprises where user_id = $1 and opened_at is null and ${isTreat} order by id`,
    [userId],
  );
  if (rows.length === 0) return [];
  const { rows: won } = await tx.query<Pick<Reached, 'bosses' | 'mocks'>>(
    `select coalesce(array_agg(ref) filter (where kind = 'boss'), '{}') as bosses, count(*) filter (where kind = 'mock')::int as mocks
       from learner.xp_events where user_id = $1 and kind in ('boss', 'mock')`,
    [userId],
  );
  const reached: Reached = { ...((await load?.(tx, userId, now)) ?? { level: 0, streak: 0 }), ...won[0]! };
  return rows.filter(({ milestone }) => isReached(milestone, reached)).map(({ id }) => id);
}

/** With those from the time when a treat came in a chest. */
async function openedTreats(tx: pg.PoolClient, userId: string): Promise<Treat[]> {
  const { rows } = await tx.query<Treat>(
    `select title, body, (opened_at at time zone 'Asia/Manila')::date as "openedOn" from learner.surprises
      where user_id = $1 and opened_at is not null and (kind = 'treat' or ${isTreat}) order by opened_at desc, id desc`,
    [userId],
  );
  return rows;
}

/** What the chest of today holds: what is only for this day, a note if it is the turn of one, or a theme or sticker. */
async function chooseSurprise(tx: pg.PoolClient, userId: string, today: string): Promise<string | null> {
  const { rows } = await tx.query<{ id: string; kind: Last['kind']; special: boolean }>(
    `select id, kind, milestone is not null as special from learner.surprises
      where user_id = $1 and opened_at is null and (milestone is null or milestone = $2) order by id`,
    [userId, onlyOn(today)],
  );
  const { rows: recent } = await tx.query<{ kind: Last['kind'] | null }>(
    `select s.kind from learner.chests c left join learner.surprises s on s.id = c.surprise_id and s.user_id = $1
      where c.user_id = $1 order by c.day desc limit $2`,
    [userId, chestsBetweenNotes],
  );
  const noteIsDue = !recent.some(({ kind }) => kind === 'note');
  const chosen =
    rows.find(({ special }) => special) ??
    (noteIsDue ? rows.find(({ kind }) => kind === 'note') : undefined) ??
    rows.find(({ kind }) => kind === 'theme' || kind === 'sticker');
  return chosen?.id ?? null;
}

/** No sticker comes twice before she has them all. */
async function nextSticker(tx: pg.PoolClient, userId: string): Promise<string> {
  const { rows } = await tx.query<{ count: number }>(
    'select count(*)::int as count from learner.chests where user_id = $1 and sticker is not null',
    [userId],
  );
  return stickers[rows[0]!.count % stickers.length]!.id;
}

async function newestChest(tx: pg.PoolClient, userId: string): Promise<ChestState['last']> {
  const { rows } = await tx.query<Pick<Last, 'day' | 'body' | 'sticker'> & { kind: Last['kind'] | null; title: string | null }>(
    `select c.day, c.sticker, s.kind, s.title, s.body
       from learner.chests c left join learner.surprises s on s.id = c.surprise_id and s.user_id = $1
      where c.user_id = $1 order by c.day desc limit 1`,
    [userId],
  );
  if (!rows[0]) return null;
  const { day, sticker, kind, title, body } = rows[0];
  return {
    day,
    kind: kind ?? 'sticker',
    title: title ?? stickers.find(({ id }) => id === sticker)?.name ?? 'A sticker',
    body,
    sticker,
    recap: await recapOf(tx, userId, day),
  };
}

/** What she did on that day, in Manila. */
async function recapOf(tx: pg.PoolClient, userId: string, day: string): Promise<Last['recap']> {
  const { rows } = await tx.query<{ slugs: string[]; reviews: number; mastered: number }>(
    `select coalesce(array_agg(ref) filter (where kind = 'lesson'), '{}') as slugs,
       count(*) filter (where kind = 'review')::int as reviews, count(*) filter (where kind = 'mastered')::int as mastered
       from learner.xp_events where user_id = $1 and (earned_at at time zone 'Asia/Manila')::date = $2`,
    [userId, day],
  );
  const { slugs, reviews, mastered } = rows[0]!;
  return { lessons: lessons.filter(({ slug }) => slugs.includes(slug)).map(({ title }) => title), reviews, mastered };
}
