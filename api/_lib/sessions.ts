import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import { bossSize } from '../../shared/path.js';
import { weakestSkills, type SkillAnswers } from '../../shared/picking.js';
import { publicQuestion } from '../../shared/question.js';
import type { NewSession, QuizSession } from '../../shared/quiz.js';
import { sessionFeedback, type Bosses } from './answers.js';
import { AppError } from './errors.js';
import { pickDiagnostic, pickPractice, pickQuestions, type Candidate, type DiagnosticCandidate, type Item } from './pick.js';
import { askableMistakes, syncWithBank } from './reviews.js';
import { practisable, publicStimulus } from './topics.js';

/** Called for a question that is left out because the app cannot show its format. */
export type OnSkip = (question: { questionId: string; version: number }) => void;

/**
 * Starts a session, or returns the stored one if this id is already hers. She has one starting test, and one boss at a
 * time in a topic, so these may come back with another id than this one. Without `bosses` there are none.
 */
export async function startSession(
  tx: pg.PoolClient,
  userId: string,
  wanted: NewSession,
  now: Date,
  onSkip: OnSkip,
  bosses?: Bosses,
): Promise<QuizSession> {
  const stored = await findSession(tx, userId, wanted.id, onSkip);
  if (stored) return stored;
  const current = await currentSession(tx, userId, wanted, now, bosses);
  if (current) return loadSession(tx, userId, current, onSkip);

  const items = await pickItems(tx, userId, wanted, now);
  if (items.length === 0 || (wanted.kind === 'boss' && items.length < bossSize)) throw new AppError('not_found');
  await insertSession(tx, userId, wanted, items, now);
  return loadSession(tx, userId, wanted.id, onSkip);
}

/** Saves a new session, or does nothing if this id is taken. Only a mock has a deadline. */
export async function insertSession(
  tx: pg.PoolClient, userId: string, { id, kind }: Pick<QuizSession, 'id' | 'kind'>, items: Item[], now: Date, deadline?: Date,
): Promise<void> {
  // The same request may be running twice. The second insert waits for the first, then does nothing.
  await tx.query(
    `insert into learner.sessions (id, user_id, kind, items, started_at, deadline)
     values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing`,
    [id, userId, kind, JSON.stringify(items), now, deadline ?? null],
  );
}

/** The session that this start leads to instead of a new one. */
async function currentSession(
  tx: pg.PoolClient, userId: string, { kind, topic }: NewSession, now: Date, bosses?: Bosses,
): Promise<string | null> {
  if (kind === 'diagnostic') return firstDiagnostic(tx, userId);
  if (kind !== 'boss') return null;
  if (!bosses || !topic) throw new AppError('invalid');
  return bosses.current(tx, userId, topic, now);
}

/** The id of her starting test, open or finished. The lock lets two starts at once save only one. */
async function firstDiagnostic(tx: pg.PoolClient, userId: string): Promise<string | null> {
  await tx.query('select 1 from learner.members where user_id = $1 for no key update', [userId]);
  // A separate query, so it sees a session that the lock has just waited for.
  const { rows } = await tx.query<{ id: string }>(
    `select id from learner.sessions where user_id = $1 and kind = 'diagnostic' order by started_at, id limit 1`,
    [userId],
  );
  return rows[0]?.id ?? null;
}

async function pickItems(tx: pg.PoolClient, userId: string, wanted: NewSession, now: Date): Promise<Item[]> {
  if (wanted.kind === 'review') return pickQuestions(await reviewCandidates(tx, userId, wanted, now), wanted.count, Math.random);
  const candidates = await practiceCandidates(tx, userId, wanted);
  if (wanted.kind === 'diagnostic' || wanted.kind === 'boss') return pickDiagnostic(candidates, Math.random);
  if (wanted.skill) return pickQuestions(candidates, wanted.count, Math.random);
  const skills = [...new Set(candidates.map((q) => q.skill))];
  const weakest = weakestSkills(skills, await lastAnswers(tx, userId), Math.random);
  return pickPractice(candidates, weakest, wanted.count, Math.random);
}

/** Her last 10 answers in each skill, from every kind of session. */
async function lastAnswers(tx: pg.PoolClient, userId: string): Promise<SkillAnswers[]> {
  const { rows } = await tx.query<SkillAnswers>(
    `select skill_id as skill, count(*)::int as answers, count(*) filter (where correct)::int as correct
     from (select skill_id, correct, row_number() over (partition by skill_id order by answered_at desc, id desc) as place
       from learner.attempts where user_id = $1) a
     where place <= 10 group by skill_id`,
    [userId],
  );
  return rows;
}

/** Every question that can be practised now, or those of one topic or skill. */
export async function practiceCandidates(
  tx: pg.PoolClient, userId: string, wanted: Pick<NewSession, 'topic' | 'skill'>,
): Promise<DiagnosticCandidate[]> {
  const { rows } = await tx.query<DiagnosticCandidate>(
    `select c.*, t.subtest_id as subtest, a."lastAnsweredAt"
     from (select q.id, q.version, q.topic_id as topic, q.skill_id as skill, q.difficulty, q.stimulus_id as "stimulusId" from ${practisable}
       and ($2::text is null or q.topic_id = $2) and ($3::text is null or q.skill_id = $3)) c
     join public.topics t on t.id = c.topic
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
       ${publicStimulus} as stimulus,
       (select jsonb_agg(jsonb_build_object('position', o.position::int,
            'body', v.snapshot->'options'->(o.position::int - 1)->>'body',
            'visual', v.snapshot->'options'->(o.position::int - 1)->'visual') order by o.place)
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
