// The mock exam through the real app, against the Neon development branch as cse_app. Each scenario has its own members
// and clock, and they run side by side.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { mockAnswers, mockList, mockResult, mockState, type MockAnswers, type MockList, type MockResult, type MockState } from '../../../shared/mock.js';
import type { QuizSession } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';
import { checkXp, rebuildReviews } from '../rebuild.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [starter, other, drafter, ender, blank, long, short] = ['starter', 'other', 'drafter', 'ender', 'blank', 'long', 'short'].map((name) => `test-${run}-mock-${name}`) as
  [string, string, string, string, string, string, string];
const members = [starter, other, drafter, ender, blank, long, short];
/** Her subtests in the order of the bank. */
let subtests: { id: string; name: string }[];

let db: Db;
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 3 });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
  subtests = (await owner.query<{ id: string; name: string }>('select id, name from public.subtests order by sort')).rows;
});
afterAll(async () => {
  for (const table of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** The app as this member uses it, with a clock of its own. */
function appFor(user: string, start: string, database = db) {
  let now = new Date(start);
  const app = createApp({ db: database, verifyToken: async () => user, signIn: new Hono(), clock: () => now, log: () => {} });
  const ask = (method: string, path: string, body?: object) =>
    app.request(`/api${path}`, { method, body: body && JSON.stringify(body) });
  const read = async <T>(method: string, path: string, body?: object) => {
    const response = await ask(method, path, body);
    expect(response.status, path).toBe(200);
    return (await response.json()) as T;
  };
  return {
    ask,
    setTime: (time: string) => (now = new Date(time)),
    // A reply that is the same after parsing has no field that isn't in the schema.
    begin: async (id: string = randomUUID(), count = 50) => same(mockState, await read<MockState>('POST', '/mocks', { id, count })),
    load: async (id: string) => same(mockState, await read<MockState>('GET', `/mocks/${id}`)),
    list: async () => same(mockList, await read<MockList>('GET', '/mocks')),
    answers: async (id: string) => same(mockAnswers, await read<MockAnswers>('GET', `/mocks/${id}/answers`)),
    finish: async (id: string) => same(mockResult, await read<MockResult>('POST', `/mocks/${id}/finish`)),
    draft: (id: string, ...changes: object[]) => ask('PUT', `/mocks/${id}/draft`, { changes }),
  };
}
function same<T>(schema: { parse(value: unknown): T }, reply: T): T {
  expect(schema.parse(reply)).toEqual(reply);
  return reply;
}
/** The real database, but `change` sees each query with its result, and may give another one or throw. */
const watched = (change: (sql: string, values: unknown[] | undefined, result: pg.QueryResult) => pg.QueryResult): Db => ({
  ...db,
  withUser: (user, work) => db.withUser(user, (tx, member) => work(new Proxy(tx, {
    get: (target, name) => name !== 'query' ? Reflect.get(target, name)
      : async (sql: string, values?: unknown[]) => change(sql, values, await target.query(sql, values)),
  }), member)),
});
/** The parts of a result: right answers and total for each subtest. */
const partsOf = (...scores: [number, number][]) => scores.map(([correct, total], i) => ({ ...subtests[i]!, correct, total }));
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];
const secret = /"(answer|solution|rationales?|trap|source|snapshot|difficulty|correct|is_correct)"/;

/** Where the right option of a question is, from the bank. */
async function rightOf(questionId: string): Promise<number> {
  const { rows } = await owner.query<{ position: number }>(
    'select position from public.question_options where question_id = $1 and is_correct', [questionId],
  );
  return rows[0]!.position;
}
const wrongOf = async (questionId: string) => ((await rightOf(questionId)) % 4) + 1;
const savedOf = async (user: string) =>
  (await owner.query<{ id: string; chosen: number; correct: boolean; ms: number }>(
    'select question_id as id, chosen, correct, ms from learner.attempts where user_id = $1', [user],
  )).rows;
const mockXp = async (user: string) =>
  (await owner.query(`select ref, xp from learner.xp_events where user_id = $1 and kind = 'mock'`, [user])).rows;

test.concurrent('five starts at once give one mock with 50 fitting questions, which only she can see', async () => {
  const app = appFor(starter, '2027-01-05T10:00:00+08:00');
  // She has answered some questions of each topic before.
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, finished_at) values (gen_random_uuid(), $1, 'practice', '[]', '2027-01-04') returning id)
     insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, s.id, q.id, q.version, q.topic_id, q.skill_id, 1, true, 1000, '2027-01-04' from s,
       (select *, row_number() over (partition by topic_id order by slug) as place from public.questions where status in ('checked', 'verified')) q
     where q.place <= 5`,
    [starter],
  );
  expect(await app.list()).toEqual({ now: '2027-01-05T02:00:00.000Z', open: null, last: null, older: [], full: true });

  const wanted = Array.from({ length: 5 }, () => randomUUID());
  const started = await Promise.all(wanted.map((id) => app.begin(id)));
  for (const mock of started) expect(mock).toEqual(started[0]);
  const { id, questions, ...rest } = started[0]!;
  expect(wanted).toContain(id);
  expect(rest).toEqual({ now: '2027-01-05T02:00:00.000Z', deadline: '2027-01-05T03:03:00.000Z', draft: {}, result: null });

  // Counted in the bank, apart from the code.
  const { rows } = await owner.query<{ id: string; subtest: string; stimulus: string | null; seen: boolean }>(
    `select q.id, t.subtest_id as subtest, q.stimulus_id as stimulus,
       exists (select 1 from learner.attempts where user_id = $2 and question_id = q.id) as seen
     from unnest($1::uuid[]) with ordinality w(id, place) join public.questions q on q.id = w.id
     join public.topics t on t.id = q.topic_id where q.status in ('checked', 'verified') order by w.place`,
    [questions.map((q) => q.id), starter],
  );
  expect(new Set(rows.map((q) => q.id)).size).toBe(50);
  expect(rows.filter((q) => q.seen)).toEqual([]);
  expect(rows.map((q) => q.subtest)).toEqual([13, 13, 12, 12].flatMap((places, i) => Array<string>(places).fill(subtests[i]!.id)));
  const passages = rows.map((q) => q.stimulus ?? q.id);
  expect(passages.filter((stimulus, i) => stimulus !== passages[i - 1])).toHaveLength(new Set(passages).size);

  // Much later it is still the same mock, and starting again doesn't end it.
  app.setTime('2027-01-08T10:00:00+08:00');
  expect(await app.begin()).toEqual({ ...started[0], now: '2027-01-08T02:00:00.000Z' });
  expect((await app.list()).open).toEqual({ id, answered: 0, total: 50, deadline: rest.deadline });

  // Another member, somebody who isn't one, and a session of another kind.
  const theirs = appFor(other, '2027-01-05T10:00:00+08:00');
  const stranger = appFor(`test-${run}-mock-stranger`, '2027-01-05T10:00:00+08:00');
  const { rows: practices } = await owner.query<{ id: string }>(`select id from learner.sessions where user_id = $1 and kind = 'practice'`, [starter]);
  const practice = practices[0]!.id;
  const change = { questionId: questions[0]!.id, chosen: 1, ms: 1, at: '2027-01-05T02:00:00.000Z' };
  const requests = (mock: string) => [
    ['GET', `/mocks/${mock}`], ['GET', `/mocks/${mock}/answers`], ['PUT', `/mocks/${mock}/draft`, { changes: [change] }], ['POST', `/mocks/${mock}/finish`],
    ['POST', '/mocks', { id: mock, count: 50 }], ['GET', '/mocks'],
  ] as [string, string, object?][];
  for (const [method, path, body] of requests(id).slice(0, 5)) expect(await refusal(await theirs.ask(method, path, body)), path).toEqual([404, 'not_found']);
  for (const [method, path, body] of requests(id)) expect(await refusal(await stranger.ask(method, path, body)), path).toEqual([403, 'not_member']);
  for (const [method, path, body] of requests(practice).slice(0, 4)) expect(await refusal(await app.ask(method, path, body)), path).toEqual([404, 'not_found']);
  expect(await theirs.list()).toMatchObject({ open: null, last: null });
  expect((await owner.query(`select id from learner.sessions where user_id = any($1) and kind = 'mock'`, [members.slice(0, 2)])).rows).toEqual([{ id }]);
});

test.concurrent('answers and flags change until 30 seconds after the end, and no reply tells right from wrong', async () => {
  const app = appFor(drafter, '2027-01-05T10:00:00+08:00');
  const { id, questions, deadline } = await app.begin();
  const [first, second, third] = questions.map((q) => q.id) as [string, string, string];
  const [right, wrong] = [await rightOf(first), await wrongOf(first)];
  const at = (second: number) => new Date(Date.UTC(2027, 0, 5, 2, 0, second)).toISOString();
  app.setTime('2027-01-05T10:10:00+08:00');

  const replies = [];
  for (const [chosen, second] of [[right, 1], [wrong, 2]] as const) {
    const response = await app.draft(id, { questionId: first, chosen, ms: 1000 * second, at: at(second) });
    replies.push([response.status, await response.text(), [...response.headers]]);
  }
  expect(replies[0]).toEqual(replies[1]);
  expect(replies[0]![0]).toBe(204);
  // Several at once, one of them with an id in capitals. Then a repeat and an older change.
  await app.draft(id, { questionId: first, flagged: true, ms: 3000, at: at(3) }, { questionId: second.toUpperCase(), flagged: true, ms: 5, at: at(3) });
  await app.draft(id, { questionId: first, flagged: true, ms: 3000, at: at(3) });
  await app.draft(id, { questionId: first, chosen: right, flagged: false, ms: 9000, at: at(1) });
  const draft = {
    [first]: { chosen: wrong, flagged: true, ms: 3000, at: at(3) }, [second]: { chosen: null, flagged: true, ms: 5, at: at(3) },
  };
  const loaded = await app.load(id);
  expect(loaded).toEqual({ id, now: '2027-01-05T02:10:00.000Z', deadline, questions, draft, result: null });
  expect((await app.list()).open).toMatchObject({ answered: 1, total: 50 });

  // One question that isn't in it, and nothing of the request is saved.
  const foreign = { questionId: randomUUID(), chosen: 1, ms: 1, at: at(9) };
  expect(await refusal(await app.draft(id, { questionId: third, chosen: 1, ms: 1, at: at(9) }, foreign))).toEqual([400, 'invalid']);
  expect((await app.load(id)).draft).toEqual(draft);

  // Every route that reads, in the middle of the mock. `/topics` and `/progress` only count saved answers, and there are none.
  const paths = [
    '/me', '/topics', '/today', '/lessons', '/chest', '/path', '/progress', '/mistakes', '/mocks', `/mocks/${id}`, `/sessions/${id}`,
  ];
  for (const path of paths) {
    const response = await app.ask('GET', path);
    expect(response.status, path).toBe(200);
    const text = await response.text();
    expect(text, path).not.toMatch(secret);
    if (!path.includes(id)) expect(text, path).not.toContain(first);
  }
  expect(await refusal(await app.ask('GET', `/mistakes/${first}`))).toEqual([404, 'not_found']);
  // The routes of a practice stay closed to it.
  const answer = { id: randomUUID(), questionId: first, chosen: right, ms: 1 };
  expect(await refusal(await app.ask('POST', `/sessions/${id}/answers`, answer))).toEqual([400, 'invalid']);
  expect(await refusal(await app.ask('POST', `/sessions/${id}/finish`))).toEqual([400, 'invalid']);
  const again = await app.ask('POST', '/sessions', { id, kind: 'practice', count: 10 });
  expect(await again.text()).not.toMatch(secret);
  expect(await savedOf(drafter)).toEqual([]);

  // The server's own time decides, whatever `at` says.
  app.setTime('2027-01-05T11:03:30.000+08:00');
  expect((await app.draft(id, { questionId: third, chosen: 2, ms: 1, at: '2027-01-09T00:00:00.000Z' })).status).toBe(204);
  expect((await app.load(id)).draft[third]).toEqual({ chosen: 2, flagged: false, ms: 1, at: '2027-01-05T03:03:30.000Z' });
  app.setTime('2027-01-05T11:03:30.001+08:00');
  expect(await refusal(await app.draft(id, { questionId: third, chosen: 3, ms: 1, at: at(9) }))).toEqual([409, 'session_finished']);
  expect((await app.load(id)).draft[third]!.chosen).toBe(2);
});

test.concurrent('the end grades what was saved, once and all or nothing, also days later', async () => {
  const app = appFor(ender, '2027-01-05T10:00:00+08:00');
  const { id, questions } = await app.begin();
  const [right, miss, due, early, gone, empty] = questions.map((q) => q.id) as [string, string, string, string, string, string];
  // Two of them are cards already. Only one is due on the day of the end. The answers before explain both to the rebuild.
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, finished_at) values (gen_random_uuid(), $1, 'practice', '[]', '2027-01-01') returning id),
       a as (insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
         select gen_random_uuid(), $1, s.id, q.id, q.version, q.topic_id, q.skill_id, 1, false, 1000, w.missed
         from s, unnest($2::uuid[], $3::timestamptz[]) w(id, missed) join public.questions q on q.id = w.id
         returning question_id, version, answered_at)
     insert into learner.mistakes (user_id, question_id, version, snapshot, chosen, due_on, first_missed_at, last_missed_at)
     select $1, a.question_id, a.version, v.snapshot, 1, (a.answered_at at time zone 'Asia/Manila')::date + 1, a.answered_at, a.answered_at
     from a join public.question_versions v on v.question_id = a.question_id and v.version = a.version`,
    [ender, [due, early], ['2027-01-04T04:00:00Z', '2027-01-07T04:00:00Z']],
  );
  const at = '2027-01-05T02:01:00.000Z';
  const chosen = { [right]: await rightOf(right), [miss]: await wrongOf(miss), [due]: await rightOf(due), [early]: await rightOf(early), [gone]: 1 };
  expect((await app.draft(id, ...Object.entries(chosen).map(([questionId, option]) => ({ questionId, chosen: option, ms: 7000, at })),
    { questionId: empty, flagged: true, ms: 50, at })).status).toBe(204);
  // Withdrawn: an id that the bank doesn't have.
  const hidden = randomUUID();
  await owner.query(
    `update learner.sessions set items = replace(items::text, $2, $3)::jsonb, draft = replace(draft::text, $2, $3)::jsonb where id = $1`,
    [id, gone, hidden],
  );
  // Two days later, on the day that `early` was missed: it is due only tomorrow.
  app.setTime('2027-01-07T20:00:00.123+08:00');
  const open = await app.load(id);
  expect([open.questions.length, open.result, open.draft[hidden]]).toEqual([49, null, undefined]);
  expect((await app.list()).open).toMatchObject({ id, answered: 4, total: 49 });

  let paid = 0;
  const dying = watched((sql, values, result) => {
    // The last payment is that of the mock itself, after all its answers.
    if (sql.includes('insert into learner.xp_events') && values?.[1] === 'mock') {
      paid++;
      throw new Error('lost');
    }
    return result;
  });
  expect((await appFor(ender, '2027-01-07T20:00:00+08:00', dying).ask('POST', `/mocks/${id}/finish`)).status).toBe(503);
  expect(paid).toBe(1);
  expect(await savedOf(ender)).toHaveLength(2);
  expect(await app.load(id)).toEqual(open);

  const replies = await Promise.all(Array.from({ length: 5 }, () => app.finish(id)));
  const { rows } = await owner.query<{ xp: number }>(
    `select sum(case when difficulty >= 4 then 15 else 10 end)::int as xp from public.questions where id = any($1)`, [[right, due, early]],
  );
  // The answers, one due review, and the mock.
  // One question of the first subtest was withdrawn before the end.
  const result = {
    answered: 4, correct: 3, total: 49, xp: rows[0]!.xp + 20 + 100,
    subtests: partsOf([3, 12], [0, 13], [0, 12], [0, 12]), minutes: { used: 63, of: 63 },
  };
  for (const reply of replies) expect(reply).toEqual(result);
  app.setTime('2027-01-09T10:00:00+08:00');
  expect(await app.finish(id)).toEqual(result);
  expect(await app.load(id)).toMatchObject({ questions: [], draft: {}, result });
  expect(await app.list()).toMatchObject({ open: null, last: { id, correct: 3, total: 49 } });
  expect(await mockXp(ender)).toEqual([{ ref: id, xp: 100 }]);
  // A blank question that is withdrawn after the end changes nothing any more.
  await owner.query(
    `update learner.sessions set items = replace(items::text, $2, $3)::jsonb, draft = replace(draft::text, $2, $3)::jsonb where id = $1`,
    [id, questions[10]!.id, randomUUID()],
  );
  expect(await app.load(id)).toMatchObject({ result });
  expect((await app.list()).last).toEqual({ id, correct: 3, total: 49 });
  expect(await refusal(await app.draft(id, { questionId: right, chosen: 1, ms: 1, at }))).toEqual([409, 'session_finished']);

  const saved = await owner.query<{ id: string; chosen: number; correct: boolean; ms: number; at: Date }>(
    `select question_id as id, chosen, correct, ms, answered_at as at from learner.attempts where session_id = $1`, [id],
  );
  const time = new Date('2027-01-07T12:00:00.123Z');
  expect(new Map(saved.rows.map(({ id: question, ...row }) => [question, row]))).toEqual(new Map(
    [right, miss, due, early].map((question) => [question, { chosen: chosen[question], correct: question !== miss, ms: 7000, at: time }]),
  ));
  const cards = await owner.query(
    `select question_id as id, streak, due_on::text as "dueOn" from learner.mistakes where user_id = $1`, [ender],
  );
  expect(new Map(cards.rows.map((card) => [card.id, [card.streak, card.dueOn]]))).toEqual(
    new Map([[miss, [0, '2027-01-08']], [due, [1, '2027-01-10']], [early, [0, '2027-01-08']]]),
  );
  expect(await db.withUser(ender, (tx) => rebuildReviews(tx, ender, false))).toEqual({ differences: [], missing: 0 });
  expect(await db.withUser(ender, (tx) => checkXp(tx, ender))).toEqual([]);

  // Now each answered question has its explanation, and the next mock is another one.
  const session = (await (await app.ask('GET', `/sessions/${id}`)).json()) as QuizSession;
  expect(Object.keys(session.feedback).sort()).toEqual([right, miss, due, early].sort());
  expect(session.feedback[miss]).toMatchObject({ correct: false, answer: await rightOf(miss) });
  expect((await app.begin()).id).not.toBe(id);
});

test.concurrent('a mock without an answer ends with 0 and pays nothing', async () => {
  const app = appFor(blank, '2027-01-05T10:00:00+08:00');
  const { id, questions } = await app.begin();
  await app.draft(id, { questionId: questions[0]!.id, flagged: true, ms: 1, at: '2027-01-05T02:00:00.000Z' });
  const nothing = {
    answered: 0, correct: 0, total: 50, xp: 0, subtests: partsOf([0, 13], [0, 13], [0, 12], [0, 12]), minutes: { used: 0, of: 63 },
  };
  expect([await app.finish(id), await app.finish(id)]).toEqual([nothing, nothing]);
  expect([await mockXp(blank), await savedOf(blank)]).toEqual([[], []]);
  // The start that made it, sent once more after its end.
  expect(await app.begin(id)).toMatchObject({ id, questions: [], result: nothing });
});

test.concurrent('a mock of 150 is graded in one go two days late, and then explains every question', { timeout: 40_000 }, async () => {
  const app = appFor(long, '2027-01-05T10:00:00+08:00');
  const { id, questions, deadline } = await app.begin(randomUUID(), 150);
  expect(deadline).toBe('2027-01-05T05:10:00.000Z');
  // Counted in the bank, apart from the code.
  const { rows: bank } = await owner.query<{ id: string; subtest: string; stimulus: string | null; answer: number; difficulty: number }>(
    `select q.id, t.subtest_id as subtest, q.stimulus_id as stimulus, q.difficulty,
       (select position::int from public.question_options where question_id = q.id and is_correct) as answer
     from unnest($1::uuid[]) with ordinality w(id, place) join public.questions q on q.id = w.id
     join public.topics t on t.id = q.topic_id where q.status in ('checked', 'verified') order by w.place`,
    [questions.map((q) => q.id)],
  );
  expect(new Set(bank.map((q) => q.id)).size).toBe(150);
  const parts = [38, 38, 37, 37];
  expect(bank.map((q) => q.subtest)).toEqual(parts.flatMap((places, i) => Array<string>(places).fill(subtests[i]!.id)));
  const passages = bank.map((q) => q.stimulus ?? q.id);
  expect(passages.filter((stimulus, i) => stimulus !== passages[i - 1])).toHaveLength(new Set(passages).size);

  // Of five in a row she leaves the last one blank and misses the first one.
  const chosen = bank.map(({ answer }, i) => (i % 5 === 4 ? null : i % 5 === 0 ? (answer % 4) + 1 : answer));
  const draft = Object.fromEntries(bank.flatMap((q, i) =>
    chosen[i] ? [[q.id, { chosen: chosen[i], flagged: false, ms: 1000, at: '2027-01-05T03:00:00.000Z' }]] : []));
  await owner.query('update learner.sessions set draft = $2 where id = $1', [id, JSON.stringify(draft)]);
  app.setTime('2027-01-07T20:00:00+08:00');
  expect(await refusal(await app.ask('GET', `/mocks/${id}/answers`))).toEqual([404, 'not_found']);

  const dying = watched((sql, values, result) => {
    if (sql.includes('insert into learner.xp_events') && values?.[1] === 'mock') throw new Error('lost');
    return result;
  });
  expect((await appFor(long, '2027-01-07T20:00:00+08:00', dying).ask('POST', `/mocks/${id}/finish`)).status).toBe(503);
  expect(await savedOf(long)).toEqual([]);
  let queries = 4; // those of `withUser` itself
  const counting = watched((_sql, _values, result) => {
    queries++;
    return result;
  });
  const result = await appFor(long, '2027-01-07T20:00:00+08:00', counting).finish(id);
  expect(queries).toBeLessThanOrEqual(20);

  const right = bank.filter((q, i) => chosen[i] === q.answer);
  const score = (from: number, places: number): [number, number] => [right.filter((q) => bank.indexOf(q) >= from && bank.indexOf(q) < from + places).length, places];
  expect(result).toEqual({
    answered: 120, correct: 90, total: 150, xp: 100 + right.reduce((xp, q) => xp + (q.difficulty >= 4 ? 15 : 10), 0),
    subtests: partsOf(score(0, 38), score(38, 38), score(76, 37), score(113, 37)), minutes: { used: 190, of: 190 },
  });
  expect(new Map((await savedOf(long)).map((row) => [row.id, row.chosen]))).toEqual(
    new Map(bank.flatMap((q, i) => (chosen[i] ? [[q.id, chosen[i]]] : []))),
  );
  expect(await app.finish(id)).toEqual(result);
  expect(await mockXp(long)).toEqual([{ ref: id, xp: 100 }]);
  expect((await owner.query('select 1 from learner.mistakes where user_id = $1', [long])).rowCount).toBe(30); // no card for a blank one
  expect(await db.withUser(long, (tx) => rebuildReviews(tx, long, false))).toEqual({ differences: [], missing: 0 });
  expect(await db.withUser(long, (tx) => checkXp(tx, long))).toEqual([]);

  const answers = await app.answers(id);
  expect(answers.questions).toEqual(questions);
  expect(Object.keys(answers.solved)).toHaveLength(150);
  for (const [i, q] of bank.entries()) {
    const solved = answers.solved[q.id]!;
    expect(solved).toMatchObject({ number: i + 1, answer: q.answer, chosen: chosen[i], correct: chosen[i] === q.answer });
    expect(Object.values(solved.rationales).filter(Boolean)).toHaveLength(4);
    expect(solved.solution).not.toBe('');
  }
  expect(JSON.stringify(answers).length).toBeLessThan(400_000);
  // The core explains only what she answered.
  const session = (await (await app.ask('GET', `/sessions/${id}`)).json()) as QuizSession;
  expect([session.questions.length, Object.keys(session.feedback).length]).toEqual([150, 120]);
  expect(await refusal(await appFor(other, '2027-01-07T20:00:00+08:00').ask('GET', `/mocks/${id}/answers`))).toEqual([404, 'not_found']);

  // A blank question that is withdrawn now still counts in its subtest, but there is nothing to explain any more.
  const gone = bank[149]!.id;
  await owner.query(
    `update learner.sessions set items = replace(items::text, $2, $3)::jsonb, draft = replace(draft::text, $2, $3)::jsonb where id = $1`,
    [id, gone, randomUUID()],
  );
  expect((await app.load(id)).result).toEqual(result);
  expect((await app.answers(id)).questions).toEqual(questions.slice(0, 149));

  // The older mocks, newest first. The day is that in Manila.
  const ended = async (time: string) => {
    app.setTime(time);
    const mock = await app.begin();
    await app.finish(mock.id);
    return mock.id;
  };
  const [second, third] = [await ended('2027-01-09T00:30:00+08:00'), await ended('2027-01-10T10:00:00+08:00')];
  expect(await app.list()).toMatchObject({
    open: null, last: { id: third, correct: 0, total: 50 },
    older: [{ id: second, correct: 0, total: 50, endedOn: '2027-01-09' }, { id, correct: 90, total: 150, endedOn: '2027-01-07' }],
  });

  // Question 12 is withdrawn too, after the end: the others keep their numbers. The third one was withdrawn before the end,
  // so it had no number then, and has none when it is live again.
  await owner.query(
    `update learner.sessions set items = replace(items::text, $2, $3)::jsonb, draft = replace(draft::text, $2, $3)::jsonb - $4 where id = $1`,
    [id, bank[11]!.id, randomUUID(), bank[2]!.id],
  );
  const { solved } = await app.answers(id);
  expect(bank.map((q) => solved[q.id]?.number)).toEqual(
    bank.map((_, i) => ([2, 11, 149].includes(i) ? undefined : i < 2 ? i + 1 : i)),
  );
});

test.concurrent('150 questions need a full part in each subtest', async () => {
  const { rows } = await owner.query<{ id: string; live: number }>(
    `select b.id, count(q.id)::int as live from public.subtests b left join public.topics t on t.subtest_id = b.id
     left join public.questions q on q.topic_id = t.id and q.status in ('checked', 'verified')
     group by b.id order by b.sort`,
  );
  /** The app with a bank that has only this many questions left in the last subtest. */
  const withLeft = (left: number) => appFor(short, '2027-01-05T10:00:00+08:00', watched((sql, _values, result) => {
    const last = subtests.at(-1)!.id;
    if (sql.includes('as live from public.subtests')) {
      expect(result.rows.map(({ live }) => live)).toEqual(rows.map(({ live }) => live));
      result.rows.at(-1).live = left;
    }
    if (sql.includes('"lastAnsweredAt"')) {
      let kept = 0;
      result.rows = result.rows.filter(({ subtest }) => subtest !== last || kept++ < left);
    }
    return result;
  }));
  const id = randomUUID();
  expect((await withLeft(36).list()).full).toBe(false);
  expect(await refusal(await withLeft(36).ask('POST', '/mocks', { id, count: 150 }))).toEqual([404, 'not_found']);
  expect((await owner.query('select 1 from learner.sessions where user_id = $1', [short])).rowCount).toBe(0);
  expect((await withLeft(37).list()).full).toBe(true);
  expect((await withLeft(37).begin(id, 150)).questions).toHaveLength(150);
  // An open mock comes back whatever its size.
  expect((await withLeft(37).begin(randomUUID(), 50)).id).toBe(id);
});
