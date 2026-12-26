import type pg from 'pg';
import { xpFor, type XpKind } from '../../shared/xp.js';

/**
 * Pays a reward, inside `withUser`. Returns the XP paid now, or 0 if this kind and `ref` were paid before.
 * SPEC section 3 lists the `ref` of each kind. `difficulty` counts only for `correct`,
 * which can't leave it out.
 */
export async function award(
  tx: pg.PoolClient, userId: string, kind: Exclude<XpKind, 'correct'>, ref: string, now: Date, difficulty?: number,
): Promise<number>;
export async function award(
  tx: pg.PoolClient, userId: string, kind: XpKind, ref: string, now: Date, difficulty: number,
): Promise<number>;
export async function award(
  tx: pg.PoolClient,
  userId: string,
  kind: XpKind,
  ref: string,
  now: Date,
  difficulty = 1,
): Promise<number> {
  return (await awardAll(tx, userId, kind, [{ ref, difficulty }], now)) ? xpFor(kind, difficulty) : 0;
}

/** Pays several rewards of one kind at once, and returns how many of them were not paid before. */
export async function awardAll(
  tx: pg.PoolClient, userId: string, kind: XpKind, rewards: { ref: string; difficulty: number }[], now: Date,
): Promise<number> {
  // In lower case, because the API accepts a UUID in capitals too, and that would pay twice.
  const rows = rewards.map(({ ref, difficulty }) => ({ ref: ref.toLowerCase(), xp: xpFor(kind, difficulty) }));
  const { rowCount } = await tx.query(
    `insert into learner.xp_events (user_id, kind, ref, xp, earned_at)
     select $1, $2, ref, xp, $4 from jsonb_to_recordset($3) as r(ref text, xp int) on conflict do nothing`,
    [userId, kind, JSON.stringify(rows), now],
  );
  return rowCount ?? 0;
}
