import type pg from 'pg';
import { levelAt } from '../../../shared/rewards/levels.js';
import { loadStreak } from './streak.js';

/** Her level and her longest streak, for whoever gives something at a milestone. */
export async function loadMilestones(tx: pg.PoolClient, userId: string, now: Date): Promise<{ level: number; streak: number }> {
  const { rows } = await tx.query<{ xp: number }>(
    'select coalesce(sum(xp), 0)::int as xp from learner.xp_events where user_id = $1',
    [userId],
  );
  return { level: levelAt(rows[0]!.xp).level, streak: (await loadStreak(tx, userId, now)).longest };
}
