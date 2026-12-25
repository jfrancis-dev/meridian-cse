import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import type { Today } from '../../shared/quiz.js';
import { dueReviews, syncWithBank } from './reviews.js';

/** A session `x` of hers and how far she is: $1 is her id. */
const place = `'id', x.id, 'total', jsonb_array_length(x.items), 'answered',
  (select count(*) from learner.attempts a where a.session_id = x.id and a.user_id = $1)`;

export async function loadToday(tx: pg.PoolClient, userId: string, now: Date): Promise<Today> {
  await syncWithBank(tx, userId, now);
  const { rows } = await tx.query<Today>(
    `select (select count(*)::int from ${dueReviews}) as due,
       (select jsonb_build_object(${place})
          from learner.sessions x
         where x.user_id = $1 and x.kind = 'practice' and x.finished_at is null
         order by x.started_at desc, x.id limit 1) as open,
       (select jsonb_build_object(${place}, 'finished', x.finished_at is not null)
          from learner.sessions x
         where x.user_id = $1 and x.kind = 'diagnostic'
         order by x.started_at, x.id limit 1) as diagnostic`,
    [userId, manilaToday(now)],
  );
  return rows[0]!;
}
