import type pg from 'pg';
import type { TopicList } from '../../shared/quiz.js';

/**
 * The questions the app can show now, to use after `from`. Row-level security already hides
 * those that are not live. Tasks 8a and 11a add figure series and charts here.
 */
export const practisable = `public.questions q left join public.stimuli s on s.id = q.stimulus_id
  where (s.kind is null or s.kind in ('passage', 'table'))
    and not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)`;

const answered = `count(*)::int as attempts,
  count(*) filter (where correct)::float8 / nullif(count(*), 0) as accuracy from answers`;

export async function listTopics(tx: pg.PoolClient, userId: string): Promise<TopicList> {
  const { rows } = await tx.query<TopicList['topics'][number]>(
    `with live as materialized (select q.topic_id, q.skill_id from ${practisable}),
       answers as materialized (select topic_id, skill_id, correct from learner.attempts where user_id = $1)
     select t.id, t.name, jsonb_build_object('id', b.id, 'name', b.name) as subtest,
       (select count(*)::int from live where topic_id = t.id) as live, total.attempts, total.accuracy,
       (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
            'live', (select count(*) from live where skill_id = k.id),
            'attempts', one.attempts, 'accuracy', one.accuracy) order by k.name, k.id), '[]')
          from public.skills k
          cross join lateral (select ${answered} where skill_id = k.id) one
         where k.topic_id = t.id) as skills
     from public.topics t
     join public.subtests b on b.id = t.subtest_id
     cross join lateral (select ${answered} where topic_id = t.id) total
     order by t.sort`,
    [userId],
  );
  return { topics: rows };
}
