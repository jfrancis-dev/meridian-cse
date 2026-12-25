import type pg from 'pg';
import { formats } from '../../shared/formats.js';
import type { TopicList } from '../../shared/quiz.js';

// Only the constants of `shared/formats.ts` may go into the SQL text below.
const kinds = Object.keys(formats).map((kind) => `'${kind}'`);

/**
 * The questions the app can show now, to use after `from`. Row-level security already hides
 * those that are not live. Pictures in options are left out until task 8a.
 */
export const practisable = `public.questions q left join public.stimuli s on s.id = q.stimulus_id
  where (s.kind is null or s.kind in (${kinds.join(', ')}))
    and not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)`;

/**
 * What a question is about, as `Stimulus`, with only the fields that may be sent before she answers.
 * Needs a version `v`, its stimulus `s` and the saved `d.data`.
 */
export const publicStimulus = `case
    when v.snapshot->>'stimulus' is null then null
    ${Object.entries(formats)
      .map(([kind, fields]) => {
        const data = fields.map((field) => `'${field}', d.data->'${field}'`).join(', ');
        return `when s.kind = '${kind}' then jsonb_build_object('kind', s.kind, 'data', jsonb_build_object(${data}))`;
      })
      .join('\n    ')}
    else '{}' -- not a kind the app can show, so the check in findSession leaves it out
  end`;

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
