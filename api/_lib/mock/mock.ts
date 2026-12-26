import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { manilaToday } from '../../../shared/dates.js';
import type { DraftChanges, MockAnswers, MockList, MockResult, MockState, NewMock } from '../../../shared/mock.js';
import { graceMs, isEnough, merge, minutesUsed, mockMinutes, mockSizes, placesOf, type DraftEntry } from '../../../shared/mock-rules.js';
import { explain, gradeAnswers, type Gradable, type Solved } from '../answers.js';
import { AppError } from '../errors.js';
import { pickMock } from '../pick.js';
import { insertSession, loadSession, practiceCandidates, type OnSkip } from '../sessions.js';
import { practisable } from '../topics.js';
import { award } from '../xp.js';

/** Each question `i` of her mock `x`, at its `place`, with its answer `a` and its text `v`, if they exist: $1 is her id. */
const questionsOf = `jsonb_array_elements(x.items) with ordinality q(i, place)
  left join learner.attempts a
    on a.session_id = x.id and a.user_id = $1 and a.question_id = (i->>'question_id')::uuid
  left join public.question_versions v
    on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int`;

/** What she did with question `i`, or null. */
const entry = `x.draft->(i->>'question_id')`;

/** Not one that was withdrawn before the end. After it, `draft` has an entry for each question that counted (`finishMock`). */
const total = `count(*) filter (where case when x.finished_at is null then v.question_id is not null
  else x.draft ? (i->>'question_id') end)::int as total`;

/** Her open mock, if there is one, or else a new one. So the reply may have another id than the request. */
export async function startMock(
  tx: pg.PoolClient, userId: string, { id, count }: NewMock, now: Date, onSkip: OnSkip,
): Promise<MockState> {
  // One start at a time, whichever device sends it.
  await tx.query('select 1 from learner.members where user_id = $1 for no key update', [userId]);
  // A separate query, so it sees a mock that the lock has just waited for.
  const open = await tx.query<{ id: string }>(
    `select id from learner.sessions where user_id = $1 and kind = 'mock' and finished_at is null order by started_at, id limit 1`,
    [userId],
  );
  if (open.rows[0]) return loadMock(tx, userId, open.rows[0].id, now, onSkip);

  const subtests = await tx.query<{ id: string }>('select id from public.subtests order by sort');
  const places = placesOf(count, subtests.rows.length);
  const parts = subtests.rows.map((subtest, i) => ({ subtest: subtest.id, places: places[i]! }));
  const items = pickMock(await practiceCandidates(tx, userId, {}), parts, Math.random);
  if (items.length < count) throw new AppError('not_found');
  const deadline = new Date(now.getTime() + mockMinutes(count) * 60_000);
  await insertSession(tx, userId, { id, kind: 'mock' }, items, now, deadline);
  return loadMock(tx, userId, id, now, onSkip);
}

/** Where she is in a mock, or how it went. It never ends one, not even after its deadline. */
export async function loadMock(tx: pg.PoolClient, userId: string, id: string, now: Date, onSkip: OnSkip): Promise<MockState> {
  const { rows } = await tx.query<{ id: string; deadline: Date; finished: boolean; draft: MockState['draft'] }>(
    `select id, deadline, finished_at is not null as finished, draft
     from learner.sessions where id = $1 and user_id = $2 and kind = 'mock'`,
    [id, userId],
  );
  const mock = rows[0];
  if (!mock) throw new AppError('not_found');
  const state = { id: mock.id, now: now.toISOString(), deadline: mock.deadline.toISOString() };
  if (mock.finished) return { ...state, questions: [], draft: {}, result: await resultOf(tx, userId, id) };
  const { questions } = await loadSession(tx, userId, id, onSkip);
  const draft = Object.fromEntries(questions.flatMap((q) => (mock.draft[q.id] ? [[q.id, mock.draft[q.id]!]] : [])));
  return { ...state, questions, draft, result: null };
}

/** Her open mock and all that ended, newest first, and whether the bank can fill the largest one. */
export async function listMocks(tx: pg.PoolClient, userId: string, now: Date): Promise<MockList> {
  const { rows } = await tx.query<{
    id: string; deadline: Date; finishedAt: Date | null; drafted: number; correct: number; total: number;
  }>(
    `select x.id, x.deadline, x.finished_at as "finishedAt", n.drafted, n.correct, n.total
     from learner.sessions x
     cross join lateral (select ${total}, count(*) filter (where a.correct)::int as correct,
         count(*) filter (where v.question_id is not null and ${entry}->>'chosen' is not null)::int as drafted
       from ${questionsOf}) n
     where x.user_id = $1 and x.kind = 'mock' order by x.finished_at desc, x.started_at, x.id`,
    [userId],
  );
  // What `startMock` picks from. A subtest without a question counts as 0.
  const bank = await tx.query<{ live: number }>(
    `select count(l.subtest_id)::int as live from public.subtests b
     left join (select t.subtest_id from (select q.topic_id from ${practisable}) q join public.topics t on t.id = q.topic_id) l
       on l.subtest_id = b.id
     group by b.id order by b.sort`,
  );
  const open = rows.find(({ finishedAt }) => !finishedAt);
  const [last, ...older] = rows.flatMap(({ id, correct, total, finishedAt }) =>
    finishedAt ? [{ id, correct, total, endedOn: manilaToday(finishedAt) }] : []);
  return {
    now: now.toISOString(),
    open: open ? { id: open.id, answered: open.drafted, total: open.total, deadline: open.deadline.toISOString() } : null,
    last: last ? { id: last.id, correct: last.correct, total: last.total } : null,
    older,
    full: isEnough(Math.max(...mockSizes), bank.rows.map(({ live }) => live)),
  };
}

/** Keeps her answers and flags until the end. Nothing is graded here, so nothing about right or wrong is known. */
export async function saveDraft(
  tx: pg.PoolClient, userId: string, id: string, changes: DraftChanges['changes'], now: Date,
): Promise<void> {
  const mock = await lockMock(tx, userId, id);
  if (mock.finished || now.getTime() > mock.deadline.getTime() + graceMs) throw new AppError('session_finished');
  const draft = new Map(Object.entries(mock.draft));
  for (const { questionId, ...change } of changes) {
    const key = questionId.toLowerCase(); // the API accepts a UUID in capitals too
    if (!mock.questionIds.includes(key)) throw new AppError('invalid');
    draft.set(key, merge(draft.get(key), change, now));
  }
  await tx.query('update learner.sessions set draft = $3 where id = $1 and user_id = $2', [
    id, userId, JSON.stringify(Object.fromEntries(draft)),
  ]);
}

/** Grades what she chose, all of it or nothing. A second call gives the same result and pays nothing more. */
export async function finishMock(tx: pg.PoolClient, userId: string, id: string, now: Date): Promise<MockResult> {
  const mock = await lockMock(tx, userId, id);
  if (!mock.finished) {
    // A withdrawn question has no row here.
    const { rows } = await tx.query<Gradable & { questionId: string; chosen: number; ms: number }>(
      `select v.question_id as "questionId", v.version, v.snapshot->>'topic' as topic, v.snapshot->>'skill' as skill,
         (v.snapshot->>'difficulty')::int as difficulty, v.snapshot->'options' as options,
         (${entry}->>'chosen')::int as chosen, (${entry}->>'ms')::int as ms
       from learner.sessions x cross join lateral jsonb_array_elements(x.items) i
       join public.question_versions v
         on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int
       where x.id = $1 and x.user_id = $2 and ${entry}->>'chosen' is not null`,
      [id, userId],
    );
    await gradeAnswers(tx, userId, id, rows.map((row) => ({ ...row, id: randomUUID() })), now);
    if (rows.length > 0) await award(tx, userId, 'mock', id, now);
    // From now on `draft` says which questions counted: null for one without a change. So a later withdrawal changes no result.
    await tx.query(
      `update learner.sessions x set finished_at = $3, draft = (
         select coalesce(jsonb_object_agg(v.question_id, ${entry}), '{}') from jsonb_array_elements(x.items) i
         join public.question_versions v on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int)
       where x.id = $1 and x.user_id = $2`,
      [id, userId, now],
    );
  }
  return resultOf(tx, userId, id);
}

/** From what is saved, so that a repeat gives the same reply. All that a mock pays has the time of its end. */
async function resultOf(tx: pg.PoolClient, userId: string, id: string): Promise<MockResult> {
  const { rows } = await tx.query<{
    started: Date; deadline: Date; ended: Date; xp: number; items: { answered: boolean; correct: boolean; counts: boolean }[];
  }>(
    `select x.started_at as started, x.deadline, x.finished_at as ended,
       (select coalesce(sum(xp), 0)::int from learner.xp_events where user_id = $1 and earned_at = x.finished_at) as xp,
       (select jsonb_agg(jsonb_build_object('answered', a.id is not null, 'correct', a.correct is true,
            'counts', x.draft ? (i->>'question_id')) order by place) from ${questionsOf}) as items
     from learner.sessions x where x.id = $2 and x.user_id = $1`,
    [userId, id],
  );
  const { started, deadline, ended, xp, items } = rows[0]!;
  const score = (some: typeof items) => ({
    correct: some.filter(({ correct }) => correct).length, total: some.filter(({ counts }) => counts).length,
  });
  const subtests = await tx.query<{ id: string; name: string }>('select id, name from public.subtests order by sort');
  // By its place, as `startMock` laid them out: a blank question that is withdrawn after the end has nothing else that tells.
  const places = placesOf(items.length, subtests.rows.length);
  let first = 0;
  return {
    answered: items.filter(({ answered }) => answered).length,
    ...score(items),
    xp,
    subtests: subtests.rows.map((subtest, i) => ({ ...subtest, ...score(items.slice(first, (first += places[i]!))) })),
    minutes: { used: minutesUsed(started, deadline, ended), of: minutesUsed(started, deadline, deadline) },
  };
}

/** Every question of a mock that has ended, with its explanation, also the blank ones. Without those that are withdrawn. */
export async function loadAnswers(tx: pg.PoolClient, userId: string, id: string, onSkip: OnSkip): Promise<MockAnswers> {
  const ended = `x.id = $2 and x.user_id = $1 and x.kind = 'mock' and x.finished_at is not null`;
  const mock = await tx.query(`select 1 from learner.sessions x where ${ended}`, [userId, id]);
  if (mock.rows.length === 0) throw new AppError('not_found');
  // It asks for the end itself too, because this is the secret part. The number counts also what was withdrawn after the
  // end, so that every question keeps the one it had in the exam.
  const { rows } = await tx.query<Solved & { questionId: string; chosen: 1 | 2 | 3 | 4 | null; number: number }>(
    `select i->>'question_id' as "questionId", (row_number() over (order by place))::int as number, a.chosen,
       v.snapshot->'options' as options, v.snapshot->>'solution' as solution,
       v.snapshot->>'trap' as trap, nullif(v.snapshot->'source', 'null') as source
     from learner.sessions x cross join lateral ${questionsOf}
     where ${ended} and x.draft ? (i->>'question_id')`,
    [userId, id],
  );
  const { questions } = await loadSession(tx, userId, id, onSkip);
  const secret = new Map(rows.map(({ questionId, chosen, number, ...solved }) => [questionId, { chosen, number, solved }]));
  // What is withdrawn has no question here.
  const counted = questions.filter((question) => secret.has(question.id));
  return {
    questions: counted,
    solved: Object.fromEntries(counted.map((question) => {
      const { chosen, number, solved } = secret.get(question.id)!;
      return [question.id, { ...explain(solved, chosen), number }];
    })),
  };
}

/** Holds the mock until the end of the transaction. Any other session is as unknown here as another person's mock. */
async function lockMock(
  tx: pg.PoolClient, userId: string, id: string,
): Promise<{ deadline: Date; finished: boolean; draft: Record<string, DraftEntry>; questionIds: string[] }> {
  const { rows } = await tx.query<Awaited<ReturnType<typeof lockMock>>>(
    `select deadline, finished_at is not null as finished, draft,
       array(select i->>'question_id' from jsonb_array_elements(items) i) as "questionIds"
     from learner.sessions where id = $1 and user_id = $2 and kind = 'mock' for update`,
    [id, userId],
  );
  if (!rows[0]) throw new AppError('not_found');
  return rows[0];
}
