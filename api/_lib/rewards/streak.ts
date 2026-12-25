import type pg from 'pg';
import { manilaToday } from '../../../shared/dates.js';
import { answersPerDay, streakOf, type Streak } from '../../../shared/rewards/streak.js';

export async function loadStreak(tx: pg.PoolClient, userId: string, now: Date): Promise<Streak> {
  const today = manilaToday(now);
  const { rows } = await tx.query<{ day: string }>(
    `select day from (select (answered_at at time zone 'Asia/Manila')::date as day from learner.attempts where user_id = $1) a
     where day <= $2 group by day having count(*) >= $3 order by day`,
    [userId, today, answersPerDay],
  );
  return streakOf(rows.map((row) => row.day), today);
}
