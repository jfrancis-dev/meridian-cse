import type pg from 'pg';
import { grade } from '../../shared/grading.js';
import type { BossResult, Explanation, Feedback, MissReason, NewAnswer, SessionResult, SubtestResult } from '../../shared/quiz.js';
import { earnedBy } from '../../shared/xp.js';
import { AppError } from './errors.js';
import { recordAnswers } from './reviews.js';
import { awardAll } from './xp.js';

/** What the core needs to know about bosses. The module `path` has the rules, and `app.ts` passes them on. */
export interface Bosses {
  /**
   * The session that a start leads to: her open boss, or the last one if it is beaten or she must wait. Null if a new one
   * may start. Refuses a boss that isn't open to her yet.
   */
  current(tx: pg.PoolClient, userId: string, topic: string, now: Date): Promise<string | null>;
  /** Decides a boss that has just ended, and pays a win once. Undefined if it has no answer. */
  end(tx: pg.PoolClient, userId: string, sessionId: string): Promise<BossResult | undefined>;
}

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
  const { rows } = await tx.query<Omit<Gradable, 'options'> & { options: Gradable['options'] | null }>(
    `select (i->>'version')::int as version, v.snapshot->>'topic' as topic, v.snapshot->>'skill' as skill,
       (v.snapshot->>'difficulty')::int as difficulty, v.snapshot->'options' as options
     from learner.sessions x cross join lateral jsonb_array_elements(x.items) i
     left join public.question_versions v
       on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int
     where x.id = $1 and x.user_id = $2 and (i->>'question_id')::uuid = $3`,
    [sessionId, userId, questionId],
  );
  const question = rows[0];
  if (!question) throw new AppError('invalid');
  if (!question.options) throw new AppError('question_withdrawn');

  await gradeAnswers(tx, userId, sessionId, [{ ...question, options: question.options, id, questionId, chosen, ms }], now);

  const [saved] = await findFeedback(tx, userId, 'a.id = $2', [id]);
  if (!saved?.feedback) throw new AppError('question_withdrawn'); // hidden a moment ago, so nothing is saved
  return saved.feedback;
}

/** What grading needs to know about a question, at the version of its session. */
export interface Gradable {
  version: number;
  topic: string;
  skill: string;
  difficulty: number;
  options: { correct: boolean }[];
}

/**
 * The one way to grade and save answers: the attempts, her mistakes with their schedules, and the XP. The caller holds
 * the lock of the session, and knows that these questions are all different, are in it and have no answer yet.
 */
export async function gradeAnswers(
  tx: pg.PoolClient, userId: string, sessionId: string, answers: (NewAnswer & Gradable)[], now: Date,
): Promise<void> {
  if (answers.length === 0) return;
  const graded = answers.map(({ options, ...answer }) => ({ ...answer, correct: grade(options, answer.chosen).correct }));
  // One statement for all, because a mock has many.
  const { rowCount } = await tx.query(
    `insert into learner.attempts
       (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select id, $1, $2, "questionId", version, topic, skill, chosen, correct, ms, $4
     from jsonb_to_recordset($3) as a(id uuid, "questionId" uuid, version int, topic text, skill text,
       chosen smallint, correct boolean, ms int)
     on conflict (id) do nothing`,
    [userId, sessionId, JSON.stringify(graded), now],
  );
  if (rowCount !== graded.length) throw new AppError('invalid'); // an id is another member's
  const recorded = await recordAnswers(tx, userId, graded, now);
  const earned = graded.flatMap((answer, i) =>
    earnedBy(answer, recorded[i]!.before, recorded[i]!.after).map((reward) => ({ ...reward, difficulty: answer.difficulty })));
  for (const kind of ['correct', 'review', 'mastered'] as const) {
    const rewards = earned.filter((reward) => reward.kind === kind);
    if (rewards.length > 0) await awardAll(tx, userId, kind, rewards, now);
  }
}

/** Closes a session and counts its answers. A second call gives the same result. */
export async function finishSession(
  tx: pg.PoolClient,
  userId: string,
  sessionId: string,
  now: Date,
  bosses?: Bosses,
): Promise<SessionResult> {
  const { kind } = await lockSession(tx, userId, sessionId);
  await tx.query(
    'update learner.sessions set finished_at = $3 where id = $1 and user_id = $2 and finished_at is null',
    [sessionId, userId, now],
  );
  const { rows } = await tx.query<SessionResult>(
    `select count(*)::int as answered, count(*) filter (where correct)::int as correct
     from learner.attempts where session_id = $1 and user_id = $2`,
    [sessionId, userId],
  );
  const result = rows[0]!;
  if (kind === 'boss') return { ...result, boss: await bosses?.end(tx, userId, sessionId) };
  return kind === 'diagnostic' ? { ...result, subtests: await bySubtest(tx, userId, sessionId) } : result;
}

/** Her answers in a session for each subtest, without those that have none. */
async function bySubtest(tx: pg.PoolClient, userId: string, sessionId: string): Promise<SubtestResult[]> {
  const { rows } = await tx.query<SubtestResult>(
    `select b.id, b.name, count(*)::int as answered, count(*) filter (where a.correct)::int as correct
     from learner.attempts a join public.topics t on t.id = a.topic_id join public.subtests b on b.id = t.subtest_id
     where a.session_id = $1 and a.user_id = $2 group by b.id order by b.sort`,
    [sessionId, userId],
  );
  return rows;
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
async function lockSession(tx: pg.PoolClient, userId: string, id: string): Promise<{ kind: string; finished: boolean }> {
  const { rows } = await tx.query<{ kind: string; finished: boolean }>(
    `select kind, finished_at is not null as finished from learner.sessions where id = $1 and user_id = $2 for update`,
    [id, userId],
  );
  if (!rows[0]) throw new AppError('not_found');
  // A mock gives no feedback before its end. Only the module `mock` saves its answers and finishes it.
  if (rows[0].kind === 'mock') throw new AppError('invalid');
  return rows[0];
}

/** What the bank says about a question once it is answered. */
export interface Solved {
  options: { body: string; correct: boolean; rationale: string; visual?: unknown }[];
  solution: string;
  trap: string | null;
  source: Explanation['source'];
}

/**
 * The only place that turns the secret part of a question into something she may see. `chosen` is null for one that she
 * left blank in a mock that has ended.
 */
export function explain<Chosen extends number | null>(
  { options, solution, trap, source }: Solved, chosen: Chosen,
): Omit<Explanation, 'chosen'> & { chosen: Chosen } {
  return {
    ...grade(options, chosen ?? 0), // no option has the position 0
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
  xp: number;
  card: Feedback['card'];
  review: Feedback['review'];
  reason: MissReason | null;
}

/**
 * What her answers earned: $1 is her id. An answer and its XP have the same time, because both come from the one
 * time of the request. So sending the answer again, or opening the session again, shows the same XP.
 */
const earnings = `select split_part(ref, ':', 1) as question_id, earned_at, sum(xp)::int as xp,
    bool_or(kind = 'review') as reviewed, bool_or(kind = 'mastered') as mastered,
    earned_at = max(earned_at) over (partition by split_part(ref, ':', 1)) as latest
  from learner.xp_events where user_id = $1 and kind in ('correct', 'review', 'mastered') group by 1, 2`;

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
         'dueOn', m.due_on, 'streak', m.streak, 'mastered', m.state = 'mastered') end as review, m.reason,
       coalesce(e.xp, 0) as xp,
       -- Mastering a version for the second time pays nothing, but it makes a gold card too.
       case when e.mastered or (e.reviewed and e.latest and m.state = 'mastered') then 'mastered'
         when e.reviewed then 'cracked' end as card
     from learner.attempts a
     left join public.question_versions v on v.question_id = a.question_id and v.version = a.version
     left join learner.mistakes m on m.user_id = a.user_id and m.question_id = a.question_id
     left join (${earnings}) e on a.correct and e.question_id = a.question_id::text and e.earned_at = a.answered_at
     where a.user_id = $1 and (${which})`,
    [userId, ...values],
  );
  return rows.map(({ questionId, chosen, options, xp, card, review, reason, ...rest }) => ({
    questionId,
    feedback: options && { ...explain({ ...rest, options }, chosen), xp, card, review, reason },
  }));
}
