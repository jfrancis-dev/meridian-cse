import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import { lessons } from '../../shared/lessons.js';
import { planFor } from '../../shared/plan.js';
import type { Today } from '../../shared/quiz.js';
import { dueReviews, syncWithBank } from './reviews.js';

/** A session `x` of hers and how far she is: $1 is her id. */
const place = `'id', x.id, 'total', jsonb_array_length(x.items), 'answered',
  (select count(*) from learner.attempts a where a.session_id = x.id and a.user_id = $1)`;

export async function loadToday(tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date): Promise<Today> {
  await syncWithBank(tx, userId, now);
  const { rows } = await tx.query<Omit<Today, 'plan'>>(
    `select (select count(*)::int from ${dueReviews}) as due,
       (select jsonb_build_object(${place})
          from learner.sessions x
         where x.user_id = $1 and x.kind = 'practice' and x.finished_at is null
         order by x.started_at desc, x.id limit 1) as open,
       (select jsonb_build_object(${place}, 'finished', x.finished_at is not null)
          from learner.sessions x
         where x.user_id = $1 and x.kind = 'diagnostic'
         order by x.started_at, x.id limit 1) as diagnostic,
       (select jsonb_build_object(${place}, 'topic', t.name)
          from learner.sessions x
          cross join lateral (select t.name from jsonb_array_elements(x.items) i(item)
            join public.questions q on q.id = (i.item->>'question_id')::uuid join public.topics t on t.id = q.topic_id limit 1) t
         where x.user_id = $1 and x.kind = 'boss' and x.finished_at is null
         order by x.started_at desc, x.id limit 1) as boss`,
    [userId, manilaToday(now)],
  );
  return { ...rows[0]!, plan: await planOf(tx, userId, dailyMinutes, now) };
}

/** Her plan of today, a day in Manila. */
export async function planOf(tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date): Promise<Today['plan']> {
  const { rows } = await tx.query<{ answers: number; finished: string[] }>(
    `select (select count(*)::int from learner.attempts
         where user_id = $1 and (answered_at at time zone 'Asia/Manila')::date = $2) as answers,
       array(select lesson_slug from learner.lesson_progress
         where user_id = $1 and (completed_at at time zone 'Asia/Manila')::date = $2) as finished`,
    [userId, manilaToday(now)],
  );
  const { answers, finished } = rows[0]!;
  return planFor(dailyMinutes, answers, lessons.filter(({ slug }) => finished.includes(slug)).map(({ minutes }) => minutes));
}
