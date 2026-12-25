// The Mistake Notebook, through the real app, against the Neon development branch as cse_app.
// The scenarios run side by side, so each has its own member, app and clock.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { mistakeCard, mistakeDetail, mistakeList, type MistakeList } from '../../shared/mistakes.js';
import { quizSession, type Feedback, type QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const members: string[] = [];
const db = createDb(DATABASE_URL!);
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 5 });

interface Question {
  id: string;
  version: number;
  kind: string | null;
  /** The text of `version`. */
  copy: {
    topic: string; skill: string; stem: string; solution: string; trap: string | null;
    source: { title: string; url: string; locator: string } | null; stimulus_data: { paragraphs?: string[] } | null;
    options: { body: string; correct: boolean; rationale: string }[];
  };
}
/** Each of another skill, and the first with a trap and a source. */
let plain: Question[];
let passage: Question;
let table: Question;
/** At their first version, which the bank has corrected since. */
let old: Question[];

beforeAll(async () => {
  const find = async (where: string, limit: number, version = 'q.version', order = 'q.slug') =>
    (
      await owner.query<Question>(
        `select * from (select distinct on (q.skill_id) q.id, v.version, s.kind, v.snapshot as copy, q.slug, q.version as live
           from public.questions q left join public.stimuli s on s.id = q.stimulus_id
           join public.question_versions v on v.question_id = q.id and v.version = ${version}
           where q.status in ('checked', 'verified') and ${where}
             and not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)
           order by q.skill_id, ${order}) found
         order by copy->>'trap' is null or coalesce(copy->'source', 'null') = 'null', slug limit ${limit}`,
      )
    ).rows;
  const complete = `v.snapshot->>'trap' is null or coalesce(v.snapshot->'source', 'null') = 'null', q.slug`;
  [plain, [passage], [table], old] = (await Promise.all([
    find('q.stimulus_id is null and q.version = 1', 8, undefined, complete),
    find(`s.kind = 'passage'`, 1),
    find(`s.kind = 'table'`, 1),
    find('q.stimulus_id is null and q.version > 1', 2, '1'),
  ])) as [Question[], [Question], [Question], Question[]];
  expect(plain[0]!.copy.trap && plain[0]!.copy.source).toBeTruthy();
});
afterAll(async () => {
  for (const name of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${name} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

const rightOf = (q: Question) => q.copy.options.findIndex((o) => o.correct) + 1;
const wrongOf = (q: Question) => (rightOf(q) % 4) + 1;
/** The same text under an id that the bank does not have, as if the question was hidden. */
const hidden = (q: Question): Question => ({ ...q, id: randomUUID() });
const json = async <T>(response: Response) => {
  expect(response.status).toBe(200);
  return (await response.json()) as T;
};
/** What she may see only after an answer. */
const secretsOf = ({ copy }: Question) => [copy.solution, ...copy.options.map((o) => o.rationale)];
const found = (text: string, secrets: string[]) => secrets.filter((s) => text.includes(JSON.stringify(s).slice(1, -1)));

/** A new member with her own app and clock. Times are in Manila, at 10 in the morning. */
async function newLearner(day: string) {
  const user = `test-${run}-${members.length}`;
  members.push(user);
  await owner.query('insert into learner.members (user_id) values ($1)', [user]);
  let time!: Date;
  const at = (date: string) => (time = new Date(`${date}T10:00:00+08:00`));
  at(day);
  const appWith = (database: Db) =>
    createApp({ db: database, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });
  const app = appWith(db);
  const send = (path: string, method = 'GET', body?: object, to = app) =>
    to.request(`/api${path}`, { method, headers: { authorization: user }, body: body && JSON.stringify(body) });

  /** Saves a mistake with a full copy, as if she had missed it. */
  const save = (
    q: Question,
    row: { state?: string; streak?: number; due_on?: string | null; mastered_version?: number; reason?: string; note?: string; missed?: string } = {},
  ) =>
    owner.query(
      `insert into learner.mistakes (user_id, question_id, version, snapshot, chosen, state, streak, due_on, mastered_version,
         reason, note, last_missed_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [user, q.id, q.version, { ...q.copy, stimulus_kind: q.kind }, wrongOf(q), row.state ?? 'learning', row.streak ?? 0,
        row.due_on ?? null, row.mastered_version, row.reason, row.note, `${row.missed ?? '2027-01-04'}T10:00:00+08:00`],
    );
  /** Saves a practice with only this question. */
  const session = async (q: Question) => {
    const id = randomUUID();
    await owner.query(
      `insert into learner.sessions (id, user_id, kind, items, started_at) values ($1, $2, 'practice', $3, $4)`,
      [id, user, JSON.stringify([{ question_id: q.id, version: q.version, order: [2, 4, 1, 3] }]), time],
    );
    return id;
  };
  const answer = async (to: string, q: Question, right: boolean, through = app) => {
    const body = { id: randomUUID(), questionId: q.id, chosen: (right ? rightOf : wrongOf)(q), ms: 9000 };
    return json<Feedback>(await send(`/sessions/${to}/answers`, 'POST', body, through));
  };
  const retry = (q: { id: string }) =>
    send('/sessions', 'POST', { id: randomUUID(), kind: 'review', question: q.id, count: 1 });
  const row = async (q: { id: string }) =>
    (await owner.query('select * from learner.mistakes where user_id = $1 and question_id = $2', [user, q.id])).rows[0];
  const list = async (query = '') => mistakeList.parse(await json(await send(`/mistakes${query}`)));
  const detail = async (q: { id: string }) => mistakeDetail.parse(await json(await send(`/mistakes/${q.id}`)));
  const change = async (q: { id: string }, body: object) =>
    mistakeCard.parse(await json(await send(`/mistakes/${q.id}`, 'PATCH', body)));
  return { user, at, app, appWith, send, save, session, answer, retry, row, list, detail, change };
}

test.concurrent.each(['plain', 'passage', 'table'])('a hidden %s question stays readable in full', async (kind) => {
  const q = hidden(kind === 'plain' ? plain[0]! : kind === 'passage' ? passage : table);
  expect(q.kind).toBe(kind === 'plain' ? null : kind);
  const her = await newLearner('2027-01-05');
  await her.save(q, { due_on: '2027-01-05' });
  const { copy } = q;
  const response = await her.send(`/mistakes/${q.id}`);
  const body = await json<unknown>(response);
  expect(mistakeDetail.parse(body)).toEqual(body); // nothing more than the type says
  expect(body).toMatchObject({
    questionId: q.id, state: 'retired', notice: 'withdrawn', due: false, dueOn: null, canRetry: false, stem: copy.stem,
    topic: { id: copy.topic, name: expect.stringMatching(/^[A-Z]/) }, skill: { id: copy.skill, name: expect.stringMatching(/^[A-Z]/) },
    question: {
      id: q.id, version: q.version, topic: copy.topic, skill: copy.skill, stem: copy.stem,
      stimulus: q.kind && { kind: q.kind, data: copy.stimulus_data },
      options: copy.options.map((option, index) => ({ position: index + 1, body: option.body, visual: null })),
    },
  });
  expect((body as { explanation: unknown }).explanation).toEqual({
    correct: false, chosen: wrongOf(q), answer: rightOf(q), solution: copy.solution, trap: copy.trap, source: copy.source,
    rationales: Object.fromEntries(copy.options.map((option, index) => [index + 1, option.rationale])),
  });
  expect((await her.retry(q)).status).toBe(404);
});

describe.concurrent('"Retry"', () => {
  test('opens that one question without its answer, and shuffles the options', async () => {
    const q = passage;
    const her = await newLearner('2027-01-05');
    await Promise.all([her.save(q, { due_on: '2027-01-09' }), her.save(plain[1]!, { due_on: '2027-01-05' })]);
    const texts = await Promise.all([1, 2, 3, 4, 5, 6].map(async () => (await her.retry(q)).text()));
    const sessions = texts.map((text) => quizSession.parse(JSON.parse(text)));
    texts.push(await (await her.send(`/sessions/${sessions[0]!.id}`)).text());
    for (const text of texts) {
      expect(found(text, secretsOf(q))).toEqual([]);
      expect(text).not.toMatch(/"(correct|rationales?|solution|answer|trap)"/);
    }
    for (const session of sessions) {
      expect(session).toMatchObject({ kind: 'review', feedback: {} });
      expect(session.questions.map((x) => x.id)).toEqual([q.id]);
      expect(session.questions[0]!.options).toHaveLength(4);
    }
    const orders = sessions.map((s) => s.questions[0]!.options.map((o) => o.position).join());
    expect(new Set(orders).size).toBeGreaterThan(1);
  });

  test('before the due date a right answer changes nothing and a miss starts again; on the date it counts', async () => {
    const q = plain[1]!;
    const her = await newLearner('2027-01-10');
    await her.save(q, { streak: 2, due_on: '2027-01-16' });
    const before = await her.row(q);
    const retries = async (right: boolean) => her.answer((await json<QuizSession>(await her.retry(q))).id, q, right);
    await retries(true);
    expect(await her.row(q)).toEqual(before);
    await retries(false);
    expect(await her.row(q)).toMatchObject({ state: 'learning', streak: 0, due_on: '2027-01-11', times_missed: 2 });
    her.at('2027-01-11');
    await retries(true);
    expect(await her.row(q)).toMatchObject({ state: 'learning', streak: 1, due_on: '2027-01-14', times_missed: 2 });
  });
});

test.concurrent('the filters, each alone and all four together, give the rows of a separate query', { timeout: 40_000 }, async () => {
  const her = await newLearner('2027-01-20');
  const [a, b, c, d, e, f, g, h] = plain as [Question, Question, Question, Question, Question, Question, Question, Question];
  const rows: [Question, Parameters<typeof her.save>[1]][] = [
    [a, { due_on: '2027-01-22', reason: 'concept' }],
    [b, { due_on: '2027-01-19', reason: 'rushed', missed: '2027-01-02' }],
    [c, { due_on: '2027-01-19', reason: 'rushed', missed: '2027-01-03' }],
    [d, { due_on: '2027-01-20' }],
    [e, { state: 'mastered', streak: 4, mastered_version: e.version, reason: 'guessed', missed: '2027-01-02' }],
    [f, { state: 'mastered', streak: 4, mastered_version: f.version, reason: 'careless', missed: '2027-01-03' }],
    [g, { state: 'learning', reason: 'careless', missed: '2027-01-03' }], // no date, and missed at the same time as f
    [hidden(h), { state: 'retired', reason: 'concept', missed: '2027-01-01' }],
    [hidden(a), { state: 'retired', reason: 'concept', missed: '2027-01-05' }],
    [passage, { due_on: '2027-01-18', reason: 'careless' }],
    [table, { due_on: '2027-01-21' }],
  ];
  await Promise.all(rows.map(([q, row]) => her.save(q, row)));

  const expected = async (filter: Record<string, string>) =>
    (
      await owner.query<{ id: string }>(
        `select question_id as id from learner.mistakes where user_id = $1
           and snapshot @> $2 and jsonb_strip_nulls(jsonb_build_object('reason', reason, 'state', state)) @> $3
         order by coalesce(due_on, 'infinity'), -extract(epoch from last_missed_at), question_id::text`,
        [her.user, ...[['topic', 'skill'], ['reason', 'state']].map((names) =>
          JSON.stringify(Object.fromEntries(Object.entries(filter).filter(([name]) => names.includes(name)))))],
      )
    ).rows.map((row) => row.id);
  const whole = await her.list();
  const all = { topic: a.copy.topic, skill: a.copy.skill, reason: 'concept' };
  const filters: [Record<string, string>, number?][] = [
    [{}, 11], [{ topic: a.copy.topic }], [{ topic: passage.copy.topic }], [{ skill: a.copy.skill }, 2], [{ skill: table.copy.skill }],
    [{ reason: 'concept' }, 3], [{ reason: 'careless' }, 3], [{ reason: 'rushed' }, 2], [{ reason: 'guessed' }, 1],
    [{ state: 'learning' }, 7], [{ state: 'mastered' }, 2], [{ state: 'retired' }, 2],
    [{ ...all, state: 'learning' }, 1], [{ ...all, state: 'retired' }, 1], [{ ...all, state: 'mastered' }, 0], [{ topic: 'nothing' }, 0],
  ];
  await Promise.all(
    filters.map(async ([filter, count]) => {
      const { mistakes, ...rest } = await her.list(`?${new URLSearchParams(filter)}`);
      const ids = mistakes.map((m) => m.questionId);
      expect(ids, JSON.stringify(filter)).toEqual(await expected(filter));
      if (count !== undefined) expect(ids, JSON.stringify(filter)).toHaveLength(count);
      else expect(ids.length).toBeGreaterThan(0);
      expect(rest).toEqual({ due: whole.due, topics: whole.topics });
    }),
  );
  const skills = whole.topics.flatMap((t) => t.skills.map((s) => `${t.id} ${s.id}`));
  expect(skills.toSorted()).toEqual([...new Set(rows.map(([q]) => `${q.copy.topic} ${q.copy.skill}`))].sort());

  // The due ones are exactly those that a review holds.
  const due = whole.mistakes.filter((m) => m.due).map((m) => m.questionId);
  expect(due).toEqual([passage, c, b, d].map((q) => q.id));
  expect(whole.due).toBe(4);
  const review = await json<QuizSession>(await her.send('/sessions', 'POST', { id: randomUUID(), kind: 'review', count: 10 }));
  expect(review.questions.map((q) => q.id).sort()).toEqual(due.toSorted());

  // No option, reason, solution or passage in the list.
  const text = await (await her.send('/mistakes')).text();
  expect(mistakeList.parse(JSON.parse(text))).toEqual(JSON.parse(text) as MistakeList);
  for (const [q] of rows) {
    const bodies = q.copy.options.map((o) => o.body).filter((body) => body.length > 20 && !q.copy.stem.includes(body));
    expect(found(text, [...secretsOf(q), ...bodies, ...(q.copy.stimulus_data?.paragraphs ?? [])])).toEqual([]);
  }
});

test.concurrent('the first read finds what the bank changed, and says it on each card', async () => {
  const her = await newLearner('2027-01-20');
  const [corrected, mastered] = old as [Question, Question];
  const [gone, goneMastered] = [hidden(plain[2]!), hidden(plain[3]!)];
  await Promise.all([
    her.save(corrected, { due_on: '2027-01-25', streak: 1 }),
    her.save(mastered, { state: 'mastered', streak: 4, mastered_version: 1 }),
    her.save(gone, { due_on: '2027-01-19' }),
    her.save(goneMastered, { state: 'mastered', streak: 4, mastered_version: 1 }),
    her.save(plain[0]!, { due_on: '2027-01-21' }),
    her.save(plain[1]!, { due_on: null }),
  ]);
  const list = await her.list();
  const states = Object.fromEntries(
    list.mistakes.map((m) => [m.questionId, [m.state, m.streak, m.dueOn, m.due, m.notice]]),
  );
  expect(states).toEqual({
    [corrected.id]: ['learning', 1, '2027-01-25', false, 'corrected'],
    [mastered.id]: ['learning', 3, '2027-01-20', true, 'mastered_before'],
    [gone.id]: ['retired', 0, null, false, 'withdrawn'],
    [goneMastered.id]: ['mastered', 4, null, false, 'withdrawn'],
    [plain[0]!.id]: ['learning', 0, '2027-01-21', false, null],
    [plain[1]!.id]: ['learning', 0, null, false, null],
  });
  expect(list.due).toBe(1);
  expect((await json<{ due: number }>(await her.send('/today'))).due).toBe(1);
  const { rows } = await owner.query('select kind from learner.mistake_changes where user_id = $1 order by kind', [her.user]);
  expect(rows).toEqual([{ kind: 'corrected' }, { kind: 'hidden' }]);

  // The old text stays until she answers the new version.
  const detail = await her.detail(corrected);
  expect(detail).toMatchObject({ canRetry: true, question: { version: 1, stem: corrected.copy.stem } });
  const session = await json<QuizSession>(await her.retry(corrected));
  expect(session.questions[0]!.version).toBeGreaterThan(1);
  const right = (
    await owner.query('select position from public.question_options where question_id = $1 and is_correct', [corrected.id])
  ).rows[0].position as number;
  const body = { id: randomUUID(), questionId: corrected.id, chosen: right, ms: 1000 };
  await json(await her.send(`/sessions/${session.id}/answers`, 'POST', body));
  expect(await her.detail(corrected)).toMatchObject({
    notice: null, streak: 1, explanation: { correct: true, chosen: right, answer: right },
  });
});

test.concurrent('a reason and a note are saved alone, and a second miss keeps both', { timeout: 30_000 }, async () => {
  const q = plain[1]!;
  const her = await newLearner('2027-01-05');
  const session = await her.session(q);
  expect((await her.answer(session, q, false)).reason).toBeNull();
  const before = await her.row(q);
  const long = 'é'.repeat(1000);
  expect(await her.change(q, { reason: 'careless' })).toMatchObject({ questionId: q.id, reason: 'careless', note: null });
  expect(await her.row(q)).toEqual({ ...before, reason: 'careless' });
  expect(await her.change(q, { note: `  ${long}\n` })).toMatchObject({ reason: 'careless', note: long });
  expect(await her.change(q, { reason: 'guessed' })).toMatchObject({ reason: 'guessed', note: long });
  expect(await her.change(q, { note: 'Read "not"' })).toMatchObject({ reason: 'guessed', note: 'Read "not"' });
  expect(await her.row(q)).toEqual({ ...before, reason: 'guessed', note: 'Read "not"' });

  // The player and the detail show it after a refresh.
  const again = await json<QuizSession>(await her.send(`/sessions/${session}`));
  expect(again.feedback[q.id]!.reason).toBe('guessed');
  expect(await her.detail(q)).toMatchObject({ reason: 'guessed', note: 'Read "not"' });

  expect((await her.answer(await her.session(q), q, false)).reason).toBe('guessed');
  expect(await her.row(q)).toMatchObject({ times_missed: 2, reason: 'guessed', note: 'Read "not"' });
  expect(await her.change(q, { note: ' ' })).toMatchObject({ reason: 'guessed', note: null });
  expect(await her.change(q, { reason: 'rushed', note: 'Both' })).toMatchObject({ reason: 'rushed', note: 'Both' });
});

test.concurrent('another member finds nothing and changes nothing, and a stranger is refused', async () => {
  const q = plain[1]!;
  const [her, other] = [await newLearner('2027-01-05'), await newLearner('2027-01-05')];
  await her.save(q, { due_on: '2027-01-05', reason: 'rushed', note: 'Mine' });
  const before = await her.row(q);
  expect(await other.list()).toEqual({ due: 0, topics: [], mistakes: [] });
  const patch = { reason: 'guessed', note: 'Not mine' };
  expect((await other.send(`/mistakes/${q.id}`)).status).toBe(404);
  expect((await other.send(`/mistakes/${q.id}`, 'PATCH', patch)).status).toBe(404);
  expect((await other.retry(q)).status).toBe(404);
  expect((await her.send(`/mistakes/${randomUUID()}`)).status).toBe(404);
  const stranger = { authorization: `test-${run}-stranger` };
  for (const init of [{}, { method: 'PATCH', body: JSON.stringify(patch) }])
    expect((await her.app.request(`/api/mistakes/${q.id}`, { headers: stranger, ...init })).status).toBe(403);
  expect((await her.app.request('/api/mistakes', { headers: stranger })).status).toBe(403);
  expect(await her.row(q)).toEqual(before);
  expect(await other.row(q)).toBeUndefined();
});

test.concurrent('two first misses of one question, from two sessions at once, are one mistake missed twice', async () => {
  const q = plain[0]!;
  const her = await newLearner('2027-01-05');
  // Both look for a mistake, and neither goes on before the other has found none.
  let waiting = 0;
  let open!: () => void;
  const both = new Promise<void>((resolve) => (open = resolve));
  const app = her.appWith({
    ...db,
    withUser: (userId, fn) =>
      db.withUser(userId, (tx, member) => {
        const query = async (sql: string, values: unknown[]) => {
          const result = await tx.query(sql, values);
          if (sql.includes('as "liveVersion"')) {
            expect(result.rows).toEqual([]);
            if (++waiting === 2) open();
            await both;
          }
          return result;
        };
        return fn(new Proxy(tx, { get: (target, key) => (key === 'query' ? query : Reflect.get(target, key)) }), member);
      }),
  });
  const [first, second] = [await her.session(q), await her.session(q)];
  await Promise.all([her.answer(first, q, false, app), her.answer(second, q, false, app)]);
  expect(waiting).toBe(2);
  expect(await her.row(q)).toMatchObject({ times_missed: 2, state: 'learning', streak: 0, due_on: '2027-01-06' });
});
