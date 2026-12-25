// Answers, finishing, reports and Today, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { feedback, quizSession, today, type Feedback, type QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-her`;
const other = `test-${run}-other`;
const idle = `test-${run}-idle`; // a member who has not started anything
const stranger = `test-${run}-stranger`;
// One is always right and one always wrong: a miss changes the review state of a question for all her answers.
const sure = `test-${run}-sure`;
const unsure = `test-${run}-unsure`;
const members = [her, other, idle, sure, unsure];

interface Snapshot {
  topic: string; skill: string; difficulty: number; solution: string; trap: string | null;
  source: { title: string; url: string; locator: string } | null;
  options: { body: string; correct: boolean; rationale: string }[];
}
interface BankQuestion { id: string; version: number; snapshot: Snapshot }

let db: Db;
/** 20 live questions, some with a source and some with a trap. */
let bank: BankQuestion[];
let time = new Date();
let logs: string[] = [];
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

// The token is the user id here. token.test.ts covers real tokens.
const appWith = (database: Db) =>
  createApp({
    db: database, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time,
    log: (line) => logs.push(line),
  });
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  app = appWith(db);
  await owner.connect();
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
  const { rows } = await owner.query<BankQuestion>(
    `select q.id, q.version, v.snapshot from public.questions q
     join public.question_versions v on v.question_id = q.id and v.version = q.version
     where q.status in ('checked', 'verified') and q.stimulus_id is null
       and not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)
     order by row_number() over (partition by q.source is null, q.trap_type is null order by q.slug), q.slug limit 20`,
  );
  bank = rows;
});
beforeEach(() => {
  time = new Date('2027-01-05T02:03:04.567Z');
  logs = [];
});
afterAll(async () => {
  for (const table of ['xp_events', 'reports', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

const get = (path: string, user = her) => app.request(`/api${path}`, { headers: { authorization: user } });
const post = (path: string, body?: object, user = her, to = app) =>
  to.request(`/api${path}`, { method: 'POST', headers: { authorization: user }, body: body && JSON.stringify(body) });
const json = async <T>(response: Response) => {
  expect(response.status).toBe(200);
  return (await response.json()) as T;
};
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

type Item = { question_id: string; version: number; order: number[] };
const itemOf = ({ id, version }: { id: string; version: number }): Item => ({
  question_id: id, version, order: [3, 1, 4, 2],
});
const gone = () => itemOf({ id: randomUUID(), version: 1 });

/** Saves a session with exactly these items. */
async function saved(items: Item[], { user = her, kind = 'practice', startedAt = time } = {}) {
  const id = randomUUID();
  await owner.query(
    'insert into learner.sessions (id, user_id, kind, items, started_at) values ($1, $2, $3, $4, $5)',
    [id, user, kind, JSON.stringify(items), startedAt],
  );
  return id;
}
/** An attempt at a question that has left the bank since. */
const attemptAt = (session: string, item: Item, correct: boolean) =>
  owner.query(
    `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms)
     values ($1, $2, $3, $4, $5, 't', 's', 1, $6, 1000)`,
    [randomUUID(), her, session, item.question_id, item.version, correct],
  );
const rightOf = (q: BankQuestion) => q.snapshot.options.findIndex((o) => o.correct) + 1;
const wrongOf = (q: BankQuestion) => (rightOf(q) % 4) + 1;
const answerTo = (q: { id: string }, chosen: number, change: object = {}) => ({
  id: randomUUID(), questionId: q.id, chosen, ms: 41_200, ...change,
});
const attemptsIn = async (session: string) =>
  (await owner.query('select * from learner.attempts where session_id = $1', [session])).rows;

/** The real database, but `after` runs behind each query with its text. */
const watched = (after: (tx: pg.PoolClient, sql: string) => Promise<void>): Db => ({
  ...db,
  withUser: (userId, fn) =>
    db.withUser(userId, (tx, member) =>
      fn(
        new Proxy(tx, {
          get: (target, key) =>
            key === 'query'
              ? async (sql: string, values: unknown[]) => {
                  const result = await target.query(sql, values);
                  await after(target, sql);
                  return result;
                }
              : Reflect.get(target, key),
        }),
        member,
      ),
    ),
});

describe('an answer', () => {
  test('gives the feedback of its version, for 20 real questions, right and wrong', async () => {
    expect(bank).toHaveLength(20);
    expect(new Set(bank.map((q) => `${!q.snapshot.source} ${!q.snapshot.trap}`)).size).toBe(4);
    const check = async (session: string, questions: BankQuestion[], choose: typeof rightOf) => {
      const replies: Record<string, Feedback> = {};
      const user = choose === rightOf ? sure : unsure;
      for (const q of questions) {
        const reply = await json<Feedback>(await post(`/sessions/${session}/answers`, answerTo(q, choose(q)), user));
        const { difficulty, solution, trap, source, options } = q.snapshot;
        expect(reply).toEqual({
          correct: choose === rightOf, chosen: choose(q), answer: rightOf(q),
          rationales: { 1: options[0]!.rationale, 2: options[1]!.rationale, 3: options[2]!.rationale, 4: options[3]!.rationale },
          solution, trap, source, xp: choose === wrongOf ? 0 : difficulty >= 4 ? 15 : 10, card: null,
          review: choose === rightOf ? null : { dueOn: '2027-01-06', streak: 0, mastered: false },
          reason: null,
        });
        expect(feedback.parse(reply)).toEqual(reply);
        replies[q.id] = reply;
      }
      expect((await json<QuizSession>(await get(`/sessions/${session}`, user))).feedback).toEqual(replies);
    };
    // Five questions at a time, side by side, because the database is far away.
    const checks: Parameters<typeof check>[] = [];
    for (const from of [0, 5, 10, 15])
      for (const choose of [rightOf, wrongOf]) {
        const five = bank.slice(from, from + 5);
        checks.push([await saved(five.map(itemOf), { user: choose === rightOf ? sure : unsure }), five, choose]);
      }
    await Promise.all(checks.map((one) => check(...one)));
  });

  test('keeps the version the session started with', async () => {
    const { rows } = await owner.query<BankQuestion>(
      `select q.id, v.version, v.snapshot from public.questions q
       join public.question_versions v on v.question_id = q.id and v.version = 1
       join public.question_versions n on n.question_id = q.id and n.version = q.version
       where q.version > 1 and q.status in ('checked', 'verified')
         and v.snapshot->>'solution' <> n.snapshot->>'solution' order by q.slug limit 1`,
    );
    const session = await saved(rows.map(itemOf));
    const reply = await json<Feedback>(await post(`/sessions/${session}/answers`, answerTo(rows[0]!, 1)));
    expect(reply.solution).toBe(rows[0]!.snapshot.solution);
    expect((await attemptsIn(session))[0].version).toBe(1);
  });

  test('is not saved if the connection dies right after the insert, and the same request then saves one', async () => {
    const session = await saved(bank.slice(0, 1).map(itemOf));
    let inserts = 0;
    const dying = appWith(
      watched(async (tx, sql) => {
        if (!sql.includes('insert into learner.attempts')) return;
        inserts++;
        await tx.query('select pg_terminate_backend(pg_backend_pid())').catch(() => {});
      }),
    );
    const answer = answerTo(bank[0]!, 1);
    expect(await refusal(await post(`/sessions/${session}/answers`, answer, her, dying))).toEqual([503, 'unavailable']);
    expect(inserts).toBe(1);
    expect(await attemptsIn(session)).toEqual([]);
    expect((await post(`/sessions/${session}/answers`, answer)).status).toBe(200);
    expect(await attemptsIn(session)).toHaveLength(1);
  });

  test.each(['in a row', 'at once'])('sent 5 times %s is saved once, with equal replies', async (how) => {
    const session = await saved(bank.slice(0, 2).map(itemOf));
    const answer = answerTo(bank[1]!, 2);
    const send = () => post(`/sessions/${session}/answers`, answer);
    const replies: Response[] = [];
    if (how === 'at once') replies.push(...(await Promise.all(Array.from({ length: 5 }, send))));
    else for (let i = 0; i < 5; i++) replies.push(await send());
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(await Promise.all(replies.map((r) => r.text()))).size).toBe(1);
    expect(await attemptsIn(session)).toMatchObject([{ id: answer.id, chosen: 2, ms: 41_200, user_id: her }]);
  });

  test('sent again after a lost reply is saved once', async () => {
    const session = await saved(bank.slice(0, 1).map(itemOf));
    const silent = appWith({
      ...db,
      withUser: async (userId, fn) => {
        await db.withUser(userId, fn);
        throw new Error('the reply was lost');
      },
    });
    const answer = answerTo(bank[0]!, 3);
    expect((await post(`/sessions/${session}/answers`, answer, her, silent)).status).toBe(503);
    expect(await attemptsIn(session)).toHaveLength(1);
    const reply = await (await post(`/sessions/${session}/answers`, answer)).text();
    expect(JSON.parse(reply).chosen).toBe(3);
    expect(await (await post(`/sessions/${session}/answers`, answer)).text()).toBe(reply);
    expect(await attemptsIn(session)).toHaveLength(1);
  });

  test('to an answered question gives the first result, whatever is sent, also after the finish', async () => {
    const session = await saved(bank.slice(0, 2).map(itemOf));
    const [q] = bank as [BankQuestion];
    const answer = answerTo(q, wrongOf(q));
    const first = await (await post(`/sessions/${session}/answers`, answer)).text();
    const again = [
      { ...answer, chosen: rightOf(q) },
      answerTo(q, rightOf(q)),
      { ...answer, id: answer.id.toUpperCase(), questionId: q.id.toUpperCase() },
      { ...answer, id: randomUUID(), questionId: q.id.toUpperCase() },
    ];
    for (const body of again) expect(await (await post(`/sessions/${session}/answers`, body)).text()).toBe(first);
    await post(`/sessions/${session}/finish`);
    for (const body of again) expect(await (await post(`/sessions/${session}/answers`, body)).text()).toBe(first);
    const late = await post(`/sessions/${session}/answers`, answerTo(bank[1]!, 1));
    expect(await refusal(late)).toEqual([409, 'session_finished']);
    expect(await attemptsIn(session)).toHaveLength(1);
  });

  test('is refused for a question outside the session, in a mock, or with an id of another member', async () => {
    const session = await saved(bank.slice(0, 1).map(itemOf));
    expect(await refusal(await post(`/sessions/${session}/answers`, answerTo(bank[1]!, 1)))).toEqual([400, 'invalid']);

    const mock = await saved(bank.slice(0, 1).map(itemOf), { kind: 'mock' });
    expect(await refusal(await post(`/sessions/${mock}/answers`, answerTo(bank[0]!, 1)))).toEqual([400, 'invalid']);
    expect(await refusal(await post(`/sessions/${mock}/finish`))).toEqual([400, 'invalid']);

    const theirs = await saved(bank.slice(0, 1).map(itemOf), { user: other });
    const answer = answerTo(bank[0]!, 1);
    expect((await post(`/sessions/${theirs}/answers`, answer, other)).status).toBe(200);
    expect(await refusal(await post(`/sessions/${session}/answers`, answer))).toEqual([400, 'invalid']);
    expect([...(await attemptsIn(session)), ...(await attemptsIn(mock))]).toEqual([]);
  });

  test('to a hidden question says it was withdrawn, before and after it was saved', async () => {
    const [never, once] = [gone(), gone()];
    const session = await saved([never, once, itemOf(bank[0]!)]);
    await attemptAt(session, once, true);
    for (const item of [never, once])
      expect(await refusal(await post(`/sessions/${session}/answers`, answerTo({ id: item.question_id }, 1)))).toEqual([
        409, 'question_withdrawn',
      ]);
    expect(await attemptsIn(session)).toHaveLength(1);
    expect((await json<QuizSession>(await get(`/sessions/${session}`))).feedback).toEqual({});
    expect(await json(await post(`/sessions/${session}/finish`))).toEqual({ answered: 1, correct: 1 });
  });
});

test('with 3 of 10 answered, the session has feedback for those 3 and nothing about the other 7', async () => {
  const ten = bank.slice(0, 10);
  const session = await saved(ten.map(itemOf));
  const answered = [ten[1]!, ten[4]!, ten[8]!];
  for (const q of answered) await post(`/sessions/${session}/answers`, answerTo(q, 1));
  const text = await (await get(`/sessions/${session}`)).text();
  const body = quizSession.parse(JSON.parse(text));
  expect(body.questions).toHaveLength(10);
  expect(Object.keys(body.feedback).sort()).toEqual(answered.map((q) => q.id).sort());

  const has = (secret: string) => text.includes(JSON.stringify(secret).slice(1, -1));
  const secretsOf = ({ snapshot }: BankQuestion) => [snapshot.solution, ...snapshot.options.map((o) => o.rationale)];
  expect(answered.flatMap(secretsOf).every(has)).toBe(true); // or the next line proves nothing
  expect(ten.filter((q) => !answered.includes(q)).flatMap(secretsOf).filter(has)).toEqual([]);
});

test('every saved time comes from the clock, and so does the number of days left', async () => {
  const id = randomUUID();
  const { questions } = await json<QuizSession>(await post('/sessions', { id, kind: 'practice', count: 2 }));
  const [started, answered, finished, reported] = [0, 1, 2, 3].map((hours) => new Date(time.getTime() + hours * 3_600_000));
  const [q] = questions as [QuizSession['questions'][number]];
  time = answered!;
  await post(`/sessions/${id}/answers`, answerTo(q, 1));
  time = finished!;
  await post(`/sessions/${id}/finish`);
  time = reported!;
  const report = { id: randomUUID(), questionId: q.id, version: q.version, reason: 'other' };
  expect((await post('/reports', report)).status).toBe(204);

  const { rows } = await owner.query(
    `select s.started_at, a.answered_at, s.finished_at, r.created_at from learner.sessions s
     join learner.attempts a on a.session_id = s.id join learner.reports r on r.id = $2 where s.id = $1`,
    [id, report.id],
  );
  expect(rows).toEqual([{ started_at: started, answered_at: answered, finished_at: finished, created_at: reported }]);
  expect((await json<QuizSession>(await get(`/sessions/${id}`))).finishedAt).toBe(finished!.toISOString());

  for (const [now, daysLeft] of [['2027-03-12T15:59:59Z', 2], ['2027-03-12T16:00:00Z', 1], ['2027-04-01T00:00:00Z', 0]] as const) {
    time = new Date(now);
    expect(await json(await get('/me'))).toMatchObject({ examDate: '2027-03-14', daysLeft });
  }
});

test('only the owner of a session reaches it, and only members reach anything', async () => {
  const session = await saved(bank.slice(0, 1).map(itemOf));
  const answer = answerTo(bank[0]!, 1);
  const report = { id: randomUUID(), questionId: bank[0]!.id, version: bank[0]!.version, reason: 'unclear' };
  const requests = (id: string) => [
    [`/sessions/${id}/answers`, answer], [`/sessions/${id}/finish`, undefined], ['/reports', report],
  ] as const;
  for (const [path, body] of requests(session)) {
    expect(await refusal(await post(path, body, idle)), path).toEqual([404, 'not_found']);
    expect(await refusal(await post(path, body, stranger)), path).toEqual([403, 'not_member']);
  }
  for (const [path, body] of requests(randomUUID()).slice(0, 2))
    expect(await refusal(await post(path, body)), path).toEqual([404, 'not_found']);
  for (const path of ['/me', '/topics', '/today', `/sessions/${session}`])
    expect(await refusal(await get(path, stranger)), path).toEqual([403, 'not_member']);
  const start = { id: randomUUID(), kind: 'practice', count: 1 };
  expect(await refusal(await post('/sessions', start, stranger))).toEqual([403, 'not_member']);

  expect(await attemptsIn(session)).toEqual([]);
  const { rows } = await owner.query('select finished_at from learner.sessions where id = $1', [session]);
  expect(rows).toEqual([{ finished_at: null }]);
});

test('finishing twice, or twice at once, gives the same counts and keeps the first time', async () => {
  const session = await saved(bank.slice(0, 5).map(itemOf));
  for (const [index, q] of bank.slice(0, 4).entries())
    await post(`/sessions/${session}/answers`, answerTo(q, index === 2 ? wrongOf(q) : rightOf(q)));
  const first = time;
  const results = await Promise.all([1, 2].map(async () => json(await post(`/sessions/${session}/finish`))));
  time = new Date(first.getTime() + 60_000);
  results.push(await json(await post(`/sessions/${session}/finish`)));

  const { rows } = await owner.query(
    `select count(*)::int as answered, sum(correct::int)::int as correct,
       (select finished_at from learner.sessions where id = $1) as finished_at
     from learner.attempts where session_id = $1`,
    [session],
  );
  expect(rows).toEqual([{ answered: 4, correct: 3, finished_at: first }]);
  expect(results).toEqual(Array(3).fill({ answered: 4, correct: 3 }));
  const empty = await saved([gone()]);
  expect(await json(await post(`/sessions/${empty}/finish`))).toEqual({ answered: 0, correct: 0 });
});

test('Today offers the newest open practice, never a finished one, a mock or that of another member', async () => {
  const open = async () => today.parse(await json(await get('/today', idle))).open;
  expect(await open()).toBeNull();
  const at = (minute: number) => ({ user: idle, startedAt: new Date(time.getTime() + minute * 60_000) });
  const older = await saved(bank.slice(0, 4).map(itemOf), at(1));
  const newer = await saved(bank.slice(0, 10).map(itemOf), at(2));
  await saved(bank.slice(0, 3).map(itemOf), { ...at(3), kind: 'mock' });
  await saved(bank.slice(0, 3).map(itemOf), { startedAt: at(4).startedAt });
  for (const q of bank.slice(0, 3)) await post(`/sessions/${newer}/answers`, answerTo(q, 1), idle);
  expect(await open()).toEqual({ id: newer, answered: 3, total: 10 });
  await post(`/sessions/${newer}/finish`, undefined, idle);
  expect(await open()).toEqual({ id: older, answered: 0, total: 4 });
  await post(`/sessions/${older}/finish`, undefined, idle);
  expect(await open()).toBeNull();
});

describe('a report', () => {
  const reports = async (id: string) =>
    (await owner.query('select question_id, version, reason, note, user_id from learner.reports where id = $1', [id])).rows;

  test('is saved once with its reason, note and version, and the note is in no log line', async () => {
    const [q] = bank as [BankQuestion];
    await saved([itemOf(q)]);
    const report = { id: randomUUID(), questionId: q.id, version: q.version, reason: 'wrong_answer', note: '  Secret words  ' };
    for (const response of await Promise.all([1, 2, 3].map(() => post('/reports', report)))) {
      expect(response.status).toBe(204);
      expect(await response.text()).toBe('');
    }
    expect((await post('/reports', { ...report, note: 'Changed' })).status).toBe(204);
    expect(await reports(report.id)).toEqual([
      { question_id: q.id, version: q.version, reason: 'wrong_answer', note: 'Secret words', user_id: her },
    ]);
    expect(logs).toHaveLength(4);
    expect(logs.join()).not.toMatch(/Secret|Changed/);
    expect(JSON.parse(logs[0]!)).toMatchObject({ route: 'POST /api/reports', status: 204 });
  });

  test('without words has no note, and works for a hidden question', async () => {
    const hidden = gone();
    await saved([hidden]);
    for (const note of [undefined, '', '   ']) {
      const id = randomUUID();
      expect((await post('/reports', { id, questionId: hidden.question_id, version: 1, reason: 'display', note })).status).toBe(204);
      expect(await reports(id)).toMatchObject([{ question_id: hidden.question_id, reason: 'display', note: null }]);
    }
  });

  test('about a question or version she was never shown is not found', async () => {
    const shown = gone();
    await saved([shown]);
    const id = randomUUID();
    for (const body of [
      { questionId: randomUUID(), version: 1 }, { questionId: shown.question_id, version: 2 },
    ])
      expect(await refusal(await post('/reports', { id, reason: 'other', ...body }))).toEqual([404, 'not_found']);
    expect(await reports(id)).toEqual([]);
  });
});
