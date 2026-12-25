import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import { publicQuestion } from '../../shared/question.js';
import type { NewSession, QuizSession } from '../../shared/quiz.js';
import { sessionFeedback } from './answers.js';
import { AppError } from './errors.js';
import { pickQuestions, type Candidate } from './pick.js';
import { askableMistakes, syncWithBank } from './reviews.js';
import { practisable } from './topics.js';

/** Called for a question that is left out because the app cannot show its format. */
export type OnSkip = (question: { questionId: string; version: number }) => void;

/** Starts a session, or returns the stored one if this id is already hers. */
export async function startSession(
  tx: pg.PoolClient,
  userId: string,
  wanted: NewSession,
  now: Date,
  onSkip: OnSkip,
): Promise<QuizSession> {
  const stored = await findSession(tx, userId, wanted.id, onSkip);
  if (stored) return stored;

  const candidates = await (wanted.kind === 'review' ? reviewCandidates : practiceCandidates)(tx, userId, wanted, now);
  if (candidates.length === 0) throw new AppError('not_found');
  const items = pickQuestions(candidates, wanted.count, Math.random);
  // The same request may be running twice. The second insert waits for the first, then does nothing.
  await tx.query(
    `insert into learner.sessions (id, user_id, kind, items, started_at)
     values ($1, $2, $3, $4, $5) on conflict (id) do nothing`,
    [wanted.id, userId, wanted.kind, JSON.stringify(items), now],
  );
  return loadSession(tx, userId, wanted.id, onSkip);
}

async function practiceCandidates(tx: pg.PoolClient, userId: string, wanted: NewSession): Promise<Candidate[]> {
  const { rows } = await tx.query<Candidate>(
    `select c.id, c.version, c."stimulusId", a."lastAnsweredAt"
     from (select q.id, q.version, q.stimulus_id as "stimulusId" from ${practisable}
       and ($2::text is null or q.topic_id = $2) and ($3::text is null or q.skill_id = $3)) c
     left join (select question_id, max(answered_at) as "lastAnsweredAt" from learner.attempts
       where user_id = $1 group by question_id) a on a.question_id = c.id`,
    [userId, wanted.topic ?? null, wanted.skill ?? null],
  );
  return rows;
}

/**
 * Her due reviews, or the one mistake she wants to retry, at their live version. The due date takes the
 * place of the last answer, so the longest due comes first.
 */
async function reviewCandidates(tx: pg.PoolClient, userId: string, wanted: NewSession, now: Date): Promise<Candidate[]> {
  await syncWithBank(tx, userId, now);
  const { rows } = await tx.query<Candidate>(
    `select q.id, q.version, q.stimulus_id as "stimulusId", m.due_on::timestamptz as "lastAnsweredAt"
     from ${askableMistakes} and case when $5::uuid is null then m.due_on <= $2 else q.id = $5 end
       and ($3::text is null or q.topic_id = $3) and ($4::text is null or q.skill_id = $4)`,
    [userId, manilaToday(now), wanted.topic ?? null, wanted.skill ?? null, wanted.question ?? null],
  );
  return rows;
}

/** An unknown session and another person's session look the same. */
export async function loadSession(
  tx: pg.PoolClient,
  userId: string,
  id: string,
  onSkip: OnSkip,
): Promise<QuizSession> {
  const session = await findSession(tx, userId, id, onSkip);
  if (!session) throw new AppError('not_found');
  return session;
}

async function findSession(tx: pg.PoolClient, userId: string, id: string, onSkip: OnSkip): Promise<QuizSession | null> {
  const { rows } = await tx.query<{ id: string; kind: QuizSession['kind']; finishedAt: Date | null }>(
    `select id, kind, finished_at as "finishedAt" from learner.sessions where id = $1 and user_id = $2`,
    [id, userId],
  );
  const session = rows[0];
  if (!session) return null;

  // Names each public field, so no answer leaves the database. Each question keeps the version it had
  // at the start. A question that is no longer live has no row here, so it is left out.
  const found = await tx.query<{ id: string; version: number }>(
    `select v.question_id as id, v.version, v.snapshot->>'topic' as topic, v.snapshot->>'skill' as skill,
       v.snapshot->>'stem' as stem,
       case
         when v.snapshot->>'stimulus' is null then null
         when s.kind = 'passage' then jsonb_build_object('kind', s.kind, 'data', jsonb_build_object(
           'title', d.data->'title', 'paragraphs', d.data->'paragraphs'))
         when s.kind = 'table' then jsonb_build_object('kind', s.kind, 'data', jsonb_build_object(
           'caption', d.data->'caption', 'columns', d.data->'columns', 'rows', d.data->'rows'))
         else '{}' -- not a kind the app can show, so the check below leaves it out
       end as stimulus,
       (select jsonb_agg(jsonb_build_object('position', o.position::int,
            'body', v.snapshot->'options'->(o.position::int - 1)->>'body', 'visual', null) order by o.place)
          from jsonb_array_elements_text(i.item->'order') with ordinality o(position, place)) as options
     from learner.sessions x
     cross join lateral jsonb_array_elements(x.items) with ordinality i(item, place)
     join public.question_versions v
       on v.question_id = (i.item->>'question_id')::uuid and v.version = (i.item->>'version')::int
     cross join lateral (select v.snapshot->'stimulus_data' as data) d
     left join public.stimuli s on s.id = v.snapshot->>'stimulus'
     where x.id = $1 and x.user_id = $2
     order by i.place`,
    [id, userId],
  );
  const questions = found.rows.flatMap((row) => {
    const question = publicQuestion.safeParse(row);
    if (question.success) return [question.data];
    onSkip({ questionId: row.id, version: row.version });
    return [];
  });
  const saved = await sessionFeedback(tx, userId, id);
  return {
    id: session.id,
    kind: session.kind,
    finishedAt: session.finishedAt?.toISOString() ?? null,
    questions,
    feedback: Object.fromEntries(questions.flatMap((q) => (saved.has(q.id) ? [[q.id, saved.get(q.id)!]] : []))),
  };
}
