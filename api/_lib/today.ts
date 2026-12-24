import type pg from 'pg';
import type { Today } from '../../shared/quiz.js';

/** Task 9b adds due reviews and the next lesson. */
export async function loadToday(tx: pg.PoolClient, userId: string): Promise<Today> {
  const { rows } = await tx.query<NonNullable<Today['open']>>(
    `select x.id, jsonb_array_length(x.items) as total,
       (select count(*)::int from learner.attempts a where a.session_id = x.id and a.user_id = $1) as answered
     from learner.sessions x
     where x.user_id = $1 and x.kind = 'practice' and x.finished_at is null
     order by x.started_at desc, x.id limit 1`,
    [userId],
  );
  return { open: rows[0] ?? null };
}
