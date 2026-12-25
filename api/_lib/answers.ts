import type pg from 'pg';
import { grade } from '../../shared/grading.js';
import type { Explanation, Feedback, MissReason, NewAnswer, SessionResult } from '../../shared/quiz.js';
import { AppError } from './errors.js';
import { recordAnswer } from './reviews.js';

/** Saves an answer once and returns its feedback (SPEC section 3, "Answering"). */
export async function saveAnswer(
  tx: pg.PoolClient,
  userId: string,
  sessionId: string,
  { id, questionId, chosen, ms }: NewAnswer,
  now: Date,
): Promise<Feedback> {
  const { finished } = await lockSession(tx, userId, sessionId);

  // A separate query, so it sees an answer that the lock has just waited for.
  const stored = await findFeedback(tx, userId, 'a.id = $2 or (a.session_id = $3 and a.question_id = $4)', [
    id, sessionId, questionId,
  ]);
  if (stored.length > 0) {
    // This id may belong to another question. What she answered here comes first.
    const { feedback } = stored.find((s) => s.questionId === questionId.toLowerCase()) ?? stored[0]!;
    if (!feedback) throw new AppError('question_withdrawn');
    return feedback;
  }
  if (finished) throw new AppError('session_finished');

  // Row-level security hides every version of a question that is no longer live, so its options are null.
  const { rows } = await tx.query<{
    version: number; topic: string; skill: string; options: { correct: boolean }[] | null;
  }>(
    `select (i->>'version')::int as version, v.snapshot->>'topic' as topic, v.snapshot->>'skill' as skill,
       v.snapshot->'options' as options
     from learner.sessions x cross join lateral jsonb_array_elements(x.items) i
     left join public.question_versions v
       on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int
     where x.id = $1 and x.user_id = $2 and (i->>'question_id')::uuid = $3`,
    [sessionId, userId, questionId],
  );
  const question = rows[0];
  if (!question) throw new AppError('invalid');
  if (!question.options) throw new AppError('question_withdrawn');

  const { correct } = grade(question.options, chosen);
  const { rowCount } = await tx.query(
    `insert into learner.attempts
       (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) on conflict (id) do nothing`,
    [id, userId, sessionId, questionId, question.version, question.topic, question.skill, chosen, correct, ms, now],
  );
  if (rowCount === 0) throw new AppError('invalid'); // the id is another member's
  await recordAnswer(tx, userId, { questionId, version: question.version, chosen, correct }, now);

  const [saved] = await findFeedback(tx, userId, 'a.id = $2', [id]);
  if (!saved?.feedback) throw new AppError('question_withdrawn'); // hidden a moment ago, so nothing is saved
  return saved.feedback;
}

/** Closes a session and counts its answers. A second call gives the same result. */
export async function finishSession(
  tx: pg.PoolClient,
  userId: string,
  sessionId: string,
  now: Date,
): Promise<SessionResult> {
  await lockSession(tx, userId, sessionId);
  await tx.query(
    'update learner.sessions set finished_at = $3 where id = $1 and user_id = $2 and finished_at is null',
    [sessionId, userId, now],
  );
  const { rows } = await tx.query<SessionResult>(
    `select count(*)::int as answered, count(*) filter (where correct)::int as correct
     from learner.attempts where session_id = $1 and user_id = $2`,
    [sessionId, userId],
  );
  return rows[0]!;
}

/** The feedback of every answered question in a session, by question id. Hidden questions have none. */
export async function sessionFeedback(
  tx: pg.PoolClient,
  userId: string,
  sessionId: string,
): Promise<Map<string, Feedback>> {
  const found = await findFeedback(tx, userId, 'a.session_id = $2', [sessionId]);
  return new Map(found.flatMap(({ questionId, feedback }) => (feedback ? [[questionId, feedback]] : [])));
}

/** Holds the session until the end of the transaction, so its answers are saved one at a time. */
async function lockSession(tx: pg.PoolClient, userId: string, id: string): Promise<{ finished: boolean }> {
  const { rows } = await tx.query<{ kind: string; finished: boolean }>(
    `select kind, finished_at is not null as finished from learner.sessions where id = $1 and user_id = $2 for update`,
    [id, userId],
  );
  if (!rows[0]) throw new AppError('not_found');
  // A mock gives no feedback before its end, and gets its own way to answer and finish in task 12a.
  if (rows[0].kind === 'mock') throw new AppError('invalid');
  return rows[0];
}

/** What the bank says about a question once it is answered. */
export interface Solved {
  options: { body: string; correct: boolean; rationale: string }[];
  solution: string;
  trap: string | null;
  source: Explanation['source'];
}

/** The only place that turns the secret part of a question into something she may see. */
export function explain({ options, solution, trap, source }: Solved, chosen: number): Explanation {
  return {
    ...grade(options, chosen),
    chosen,
    rationales: Object.fromEntries(options.map((option, index) => [index + 1, option.rationale])),
    solution,
    trap,
    source: source && { title: source.title, url: source.url, locator: source.locator },
  };
}

interface Row extends Omit<Solved, 'options'> {
  questionId: string;
  chosen: number;
  options: Solved['options'] | null;
  review: Feedback['review'];
  reason: MissReason | null;
}

/**
 * Builds feedback. It starts from saved answers, so nothing about an unanswered
 * question leaves the database. `feedback` is null if the question is no longer live.
 */
async function findFeedback(
  tx: pg.PoolClient,
  userId: string,
  which: string,
  values: string[],
): Promise<{ questionId: string; feedback: Feedback | null }[]> {
  const { rows } = await tx.query<Row>(
    `select a.question_id as "questionId", a.chosen, v.snapshot->'options' as options,
       v.snapshot->>'solution' as solution, v.snapshot->>'trap' as trap, nullif(v.snapshot->'source', 'null') as source,
       case when m.user_id is not null then jsonb_build_object(
         'dueOn', m.due_on, 'streak', m.streak, 'mastered', m.state = 'mastered') end as review, m.reason
     from learner.attempts a
     left join public.question_versions v on v.question_id = a.question_id and v.version = a.version
     left join learner.mistakes m on m.user_id = a.user_id and m.question_id = a.question_id
     where a.user_id = $1 and (${which})`,
    [userId, ...values],
  );
  return rows.map(({ questionId, chosen, options, review, reason, ...rest }) => ({
    questionId,
    feedback: options && { ...explain({ ...rest, options }, chosen), xp: 0 /* task 5a */, review, reason },
  }));
}
