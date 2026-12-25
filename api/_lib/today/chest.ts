import type pg from 'pg';
import { isReached, stickers, type ChestState, type Reached } from '../../../shared/chest.js';
import { manilaToday } from '../../../shared/dates.js';
import { lessons } from '../../../shared/lessons.js';
import { planOf } from '../today.js';

export type LoadReached = (tx: pg.PoolClient, userId: string, now: Date) => Promise<Omit<Reached, 'bosses'>>;

type Last = NonNullable<ChestState['last']>;

/** What earns the chest of the day: her finished plan. */
const isEarned = async (tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date) =>
  (await planOf(tx, userId, dailyMinutes, now)).left === 0;

/** Nothing in it tells that an unopened surprise exists. */
export async function loadChest(tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date): Promise<ChestState> {
  const last = await newestChest(tx, userId);
  return { ready: last?.day !== manilaToday(now) && (await isEarned(tx, userId, dailyMinutes, now)), last };
}

/** Opens the chest of today if she earned it. A repeat changes nothing and returns the same chest. */
export async function openChest(
  tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date, load?: LoadReached,
): Promise<ChestState> {
  // One request at a time, whichever device sends it. The queries below see what the one before has saved.
  await tx.query('select 1 from learner.members where user_id = $1 for no key update', [userId]);
  const state = await loadChest(tx, userId, dailyMinutes, now);
  if (!state.ready) return state;

  const surprise = await chooseSurprise(tx, userId, now, load);
  if (surprise) await tx.query('update learner.surprises set opened_at = $3 where user_id = $1 and id = $2', [userId, surprise, now]);
  await tx.query('insert into learner.chests (user_id, day, surprise_id, sticker, opened_at) values ($1, $2, $3, $4, $5)', [
    userId, manilaToday(now), surprise, surprise ? null : await nextSticker(tx, userId), now,
  ]);
  return { ready: false, last: await newestChest(tx, userId) };
}

/** One whose milestone she has reached, or else one without a milestone. The ids are random, so the order is too. */
async function chooseSurprise(tx: pg.PoolClient, userId: string, now: Date, load?: LoadReached): Promise<string | null> {
  const { rows } = await tx.query<{ id: string; milestone: string | null }>(
    'select id, milestone from learner.surprises where user_id = $1 and opened_at is null order by id',
    [userId],
  );
  if (rows.some(({ milestone }) => milestone !== null)) {
    const { rows: beaten } = await tx.query<{ ref: string }>(
      `select ref from learner.xp_events where user_id = $1 and kind = 'boss'`,
      [userId],
    );
    const reached = { ...((await load?.(tx, userId, now)) ?? { level: 0, streak: 0 }), bosses: beaten.map(({ ref }) => ref) };
    const special = rows.find(({ milestone }) => milestone !== null && isReached(milestone, reached));
    if (special) return special.id;
  }
  return rows.find(({ milestone }) => milestone === null)?.id ?? null;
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
