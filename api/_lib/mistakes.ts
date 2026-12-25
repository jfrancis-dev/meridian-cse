import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import type { MistakeCard, MistakeChange, MistakeDetail, MistakeFilter, MistakeList } from '../../shared/mistakes.js';
import { publicQuestion } from '../../shared/question.js';
import { explain, type Solved } from './answers.js';
import { AppError } from './errors.js';
import { askableMistakes, dueReviews, syncWithBank } from './reviews.js';
import { award } from './xp.js';

/**
 * Her mistakes, to use after `from`: $1 is her id and $2 today's date. Row-level security hides a question
 * that is not live, but its topic and skill keep their names.
 */
const mistakes = `learner.mistakes m
  left join public.topics t on t.id = m.snapshot->>'topic'
  left join public.skills k on k.id = m.snapshot->>'skill'
  left join public.questions live on live.id = m.question_id
  left join (select m.question_id, m.due_on <= $2 as due from ${askableMistakes}) askable
    on askable.question_id = m.question_id
  where m.user_id = $1`;

const card = `m.question_id as "questionId",
  jsonb_build_object('id', m.snapshot->>'topic', 'name', coalesce(t.name, m.snapshot->>'topic')) as topic,
  jsonb_build_object('id', m.snapshot->>'skill', 'name', coalesce(k.name, m.snapshot->>'skill')) as skill,
  m.snapshot->>'stem' as stem, m.state, m.streak, m.due_on as "dueOn", coalesce(askable.due, false) as due,
  m.times_missed as "timesMissed", m.reason, m.note,
  case when live.id is null then 'withdrawn'
    when m.state = 'learning' and m.mastered_version is not null then 'mastered_before'
    when m.state = 'learning' and live.version > m.version then 'corrected' end as notice`;

export async function listMistakes(
  tx: pg.PoolClient,
  userId: string,
  { topic, skill, reason, state }: MistakeFilter,
  now: Date,
): Promise<MistakeList> {
  await syncWithBank(tx, userId, now);
  const day = manilaToday(now);
  const whole = await tx.query<Pick<MistakeList, 'due' | 'topics'>>(
    `with skills as (select m.snapshot->>'topic' as topic, m.snapshot->>'skill' as id,
         coalesce(k.name, m.snapshot->>'skill') as name
       from learner.mistakes m left join public.skills k on k.id = m.snapshot->>'skill'
       where m.user_id = $1 group by 1, 2, 3)
     select (select count(*)::int from ${dueReviews}) as due,
       (select coalesce(jsonb_agg(jsonb_build_object('id', x.topic, 'name', coalesce(t.name, x.topic), 'skills', x.skills)
            order by t.sort, x.topic), '[]')
          from (select topic, jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name, id) as skills
                from skills group by topic) x
          left join public.topics t on t.id = x.topic) as topics`,
    [userId, day],
  );
  const { rows } = await tx.query<MistakeCard>(
    `select ${card} from ${mistakes}
       and ($3::text is null or m.snapshot->>'topic' = $3) and ($4::text is null or m.snapshot->>'skill' = $4)
       and ($5::text is null or m.reason = $5) and ($6::text is null or m.state = $6)
     order by m.due_on nulls last, m.last_missed_at desc, m.question_id`,
    [userId, day, topic ?? null, skill ?? null, reason ?? null, state ?? null],
  );
  return { ...whole.rows[0]!, mistakes: rows };
}

/** Everything comes from the copy that the mistake keeps, so a question that is no longer live stays readable. */
export async function loadMistake(
  tx: pg.PoolClient,
  userId: string,
  questionId: string,
  now: Date,
): Promise<MistakeDetail> {
  await syncWithBank(tx, userId, now);
  const { rows } = await tx.query<
    MistakeCard & {
      canRetry: boolean;
      version: number;
      chosen: number;
      copy: Solved & { stimulus_kind: string | null; stimulus_data: unknown };
    }
  >(
    `select ${card}, askable.question_id is not null as "canRetry", m.version, m.chosen, m.snapshot as copy
     from ${mistakes} and m.question_id = $3`,
    [userId, manilaToday(now), questionId],
  );
  if (!rows[0]) throw new AppError('not_found');
  const { version, chosen, copy, ...rest } = rows[0];
  return {
    ...rest,
    question: publicQuestion.parse({
      id: rest.questionId,
      version,
      topic: rest.topic.id,
      skill: rest.skill.id,
      stem: rest.stem,
      stimulus: copy.stimulus_kind === null ? null : { kind: copy.stimulus_kind, data: copy.stimulus_data },
      options: copy.options.map(({ body, visual }, index) => ({ position: index + 1, body, visual: visual ?? null })),
    }),
    explanation: explain(copy, chosen),
  };
}

/** Saves her reason, her note or both. Sending it again changes nothing more. */
export async function changeMistake(
  tx: pg.PoolClient,
  userId: string,
  questionId: string,
  { reason, note }: MistakeChange,
  now: Date,
): Promise<MistakeCard> {
  // A field that was not sent is null here and keeps its value.
  await tx.query(
    `update learner.mistakes set reason = coalesce($3, reason),
       note = case when $4::text is null then note else nullif($4, '') end
     where user_id = $1 and question_id = $2`,
    [userId, questionId, reason ?? null, note ?? null],
  );
  const { rows } = await tx.query<MistakeCard>(`select ${card} from ${mistakes} and m.question_id = $3`, [
    userId, manilaToday(now), questionId,
  ]);
  if (!rows[0]) throw new AppError('not_found');
  if (reason) await award(tx, userId, 'reason', questionId, now);
  return rows[0];
}
