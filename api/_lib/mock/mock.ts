import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { DraftChanges, MockList, MockResult, MockState, NewMock } from '../../../shared/mock.js';
import { graceMs, merge, mockMinutes, placesOf, type DraftEntry } from '../../../shared/mock-rules.js';
import { gradeAnswers, type Gradable } from '../answers.js';
import { AppError } from '../errors.js';
import { pickMock } from '../pick.js';
import { insertSession, loadSession, practiceCandidates, type OnSkip } from '../sessions.js';
import { award } from '../xp.js';

/** Each question `i` of her mock `x` with its answer `a` and its text `v`, if they exist: $1 is her id. */
const questionsOf = `jsonb_array_elements(x.items) i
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

/** Her open mock and the last one that ended. */
export async function listMocks(tx: pg.PoolClient, userId: string, now: Date): Promise<MockList> {
  const { rows } = await tx.query<{
    id: string; deadline: Date; finished: boolean; drafted: number; correct: number; total: number;
  }>(
    `select x.id, x.deadline, x.finished_at is not null as finished, n.drafted, n.correct, n.total
     from (select distinct on (finished_at is null) id, deadline, finished_at, items, draft
       from learner.sessions where user_id = $1 and kind = 'mock'
       order by finished_at is null, finished_at desc, started_at, id) x
     cross join lateral (select ${total}, count(*) filter (where a.correct)::int as correct,
         count(*) filter (where v.question_id is not null and ${entry}->>'chosen' is not null)::int as drafted
       from ${questionsOf}) n`,
    [userId],
  );
  const open = rows.find(({ finished }) => !finished);
  const last = rows.find(({ finished }) => finished);
  return {
    now: now.toISOString(),
    open: open ? { id: open.id, answered: open.drafted, total: open.total, deadline: open.deadline.toISOString() } : null,
    last: last ? { id: last.id, correct: last.correct, total: last.total } : null,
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
    // In the order of their ids, because each one locks its mistake. A withdrawn question has no row here.
    const { rows } = await tx.query<Gradable & { questionId: string; chosen: number; ms: number }>(
      `select v.question_id as "questionId", v.version, v.snapshot->>'topic' as topic, v.snapshot->>'skill' as skill,
         (v.snapshot->>'difficulty')::int as difficulty, v.snapshot->'options' as options,
         (${entry}->>'chosen')::int as chosen, (${entry}->>'ms')::int as ms
       from learner.sessions x cross join lateral jsonb_array_elements(x.items) i
       join public.question_versions v
         on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int
       where x.id = $1 and x.user_id = $2 and ${entry}->>'chosen' is not null
       order by v.question_id`,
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
  const { rows } = await tx.query<MockResult>(
    `select count(a.id)::int as answered, count(*) filter (where a.correct)::int as correct, ${total},
       (select coalesce(sum(xp), 0)::int from learner.xp_events where user_id = $1 and earned_at = x.finished_at) as xp
     from learner.sessions x cross join lateral ${questionsOf}
     where x.id = $2 and x.user_id = $1 group by x.id`,
    [userId, id],
  );
  return rows[0]!;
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
