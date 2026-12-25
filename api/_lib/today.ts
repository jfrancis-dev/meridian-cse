import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import type { Today } from '../../shared/quiz.js';
import { dueReviews, syncWithBank } from './reviews.js';

/** Task 9b adds the next lesson. */
export async function loadToday(tx: pg.PoolClient, userId: string, now: Date): Promise<Today> {
  await syncWithBank(tx, userId, now);
  const { rows } = await tx.query<Today>(
    `select (select count(*)::int from ${dueReviews}) as due,
       (select jsonb_build_object('id', x.id, 'total', jsonb_array_length(x.items), 'answered',
            (select count(*) from learner.attempts a where a.session_id = x.id and a.user_id = $1))
          from learner.sessions x
         where x.user_id = $1 and x.kind = 'practice' and x.finished_at is null
         order by x.started_at desc, x.id limit 1) as open`,
    [userId, manilaToday(now)],
  );
  return rows[0]!;
}
