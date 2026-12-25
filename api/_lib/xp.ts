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
  const xp = xpFor(kind, difficulty);
  // In lower case, because the API accepts a UUID in capitals too, and that would pay twice.
  const { rowCount } = await tx.query(
    `insert into learner.xp_events (user_id, kind, ref, xp, earned_at)
     values ($1, $2, $3, $4, $5) on conflict do nothing`,
    [userId, kind, ref.toLowerCase(), xp, now],
  );
  return rowCount ? xp : 0;
}
