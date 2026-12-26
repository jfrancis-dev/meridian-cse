// What earns the chest of the day, with the test clock around March 1 and the day before the exam. Through the real app,
// against the Neon development branch as cse_app. The tests run side by side, so each has its own members.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { ChestState } from '../../../shared/chest.js';
import type { MockState } from '../../../shared/mock.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');
vi.setConfig({ testTimeout: 40_000 });

const run = randomUUID().slice(0, 8);
const members: string[] = [];
let db: Db;
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 5 });

interface Question {
  id: string;
  version: number;
  topic: string;
  skill: string;
  right: number;
}
/** Twelve of one topic and twelve of another. */
let logic: Question[];
let mixed: Question[];

/** Its place in the bank's order, for a row `v` of `question_versions`. */
const rightOption = `(select o.place::int from jsonb_array_elements(v.snapshot->'options') with ordinality o(option, place)
  where (o.option->>'correct')::boolean)`;

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  const of = async (topic: string) =>
    (await owner.query<Question>(
      `select q.id, q.version, q.topic_id as topic, q.skill_id as skill, ${rightOption} as "right"
         from public.questions q join public.question_versions v on v.question_id = q.id and v.version = q.version
        where q.topic_id = $1 and q.stimulus_id is null and q.status in ('checked', 'verified') order by q.slug limit 12`,
      [topic],
    )).rows;
  logic = await of('logic');
  const words = await of('word-analogy');
  mixed = logic.flatMap((question, i) => [question, words[i]!]);
});
afterAll(async () => {
  for (const table of ['chests', 'surprises', 'xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** A new member with her own app and clock. */
async function newLearner(start: string) {
  const user = `test-${run}-earned-${members.length}`;
  members.push(user);
  await owner.query('insert into learner.members (user_id) values ($1)', [user]);
  let now = new Date(start);
  const app = createApp({ db, verifyToken: async () => user, signIn: new Hono(), clock: () => now, log: () => {} });
  const ask = async <T>(method: string, path: string, body?: object) => {
    const response = await app.request(`/api${path}`, { method, body: body && JSON.stringify(body) });
    expect(response.status, path).toBeLessThan(300);
    return (response.status === 204 ? null : await response.json()) as T;
  };
  /** A session with just these questions. */
  const begin = async (kind: string, questions: Question[]) => {
    const id = randomUUID();
    const items = questions.map((q) => ({ question_id: q.id, version: q.version, order: [1, 2, 3, 4] }));
    await owner.query('insert into learner.sessions (id, user_id, kind, items, started_at) values ($1, $2, $3, $4, $5)', [id, user, kind, JSON.stringify(items), now]);
    return id;
  };
  return {
    setTime: (time: string) => (now = new Date(time)),
    look: () => ask<ChestState>('GET', '/chest'),
    open: () => ask<ChestState>('POST', '/chest'),
    ask,
    begin,
    /** Answers one question through the real route, in a session of its own or in this one. */
    answer: async (question: Question, right: boolean, kind = 'review', session?: string) =>
      ask('POST', `/sessions/${session ?? (await begin(kind, [question]))}/answers`, {
        id: randomUUID(), questionId: question.id, chosen: right ? question.right : (question.right % 4) + 1, ms: 1000,
      }),
    /** Saves right answers to these questions of a session, without the rules of a real one, because it is faster. */
    addAnswers: (session: string, questions: Question[]) =>
      owner.query(
        `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
         select gen_random_uuid(), $1, $2, q.id, q.version, q.topic, q.skill, q.right, true, 1000, $4
           from jsonb_to_recordset($3) as q(id uuid, version int, topic text, skill text, "right" int)`,
        [user, session, JSON.stringify(questions), now],
      ),
    addNote: (title: string, milestone: string | null = null) =>
      owner.query(`insert into learner.surprises (user_id, kind, title, milestone) values ($1, 'note', $2, $3)`, [user, title, milestone]),
  };
}
const ready = { ready: true, last: null };
const needs = (kind: string, left?: number) => ({ ready: false, last: null, need: { kind, ...(left && { left }) } });

test.concurrent('until February 28 at midnight in Manila a finished plan earns it, and from March 1 it does not', async () => {
  const her = await newLearner('2027-02-28T23:59:59+08:00');
  await her.addAnswers(await her.begin('practice', logic), logic);
  await her.addAnswers(await her.begin('practice', logic), logic.slice(0, 7));
  expect(await her.look()).toEqual(needs('plan'));
  await her.addAnswers(await her.begin('practice', logic), logic.slice(0, 1)); // 20
  expect(await her.look()).toEqual(ready);
  her.setTime('2027-03-01T00:00:00+08:00');
  await her.addAnswers(await her.begin('practice', logic), logic);
  await her.addAnswers(await her.begin('practice', logic), logic);
  expect(await her.look()).toEqual(needs('mixed', 10));
  expect(await her.open()).toEqual(needs('mixed', 10)); // and nothing is saved
});

test.concurrent('a review that she clears earns it from March 1 at midnight, and not the day before', async () => {
  const her = await newLearner('2027-02-26T12:00:00+08:00');
  await her.answer(logic[0]!, false, 'practice');
  her.setTime('2027-02-28T23:00:00+08:00');
  await her.answer(logic[0]!, true);
  await her.answer(logic[1]!, false, 'practice');
  her.setTime('2027-02-28T23:59:59+08:00');
  expect(await her.look()).toEqual(needs('plan'));
  her.setTime('2027-03-01T00:00:00+08:00');
  expect(await her.look()).toEqual(needs('reviews', 1));
  await her.answer(logic[1]!, true);
  expect(await her.look()).toEqual(ready);
});

test.concurrent('all due reviews earn it, also the old ones, answered wrong, or in a mixed practice; and a later mistake takes nothing back', async () => {
  const her = await newLearner('2027-02-26T12:00:00+08:00');
  await her.answer(mixed[0]!, false, 'practice'); // due on February 27
  her.setTime('2027-02-28T12:00:00+08:00');
  await her.answer(mixed[1]!, false, 'practice'); // due on March 1
  her.setTime('2027-03-01T08:00:00+08:00');
  expect(await her.look()).toEqual(needs('reviews', 2));
  await her.answer(mixed[0]!, false);
  expect(await her.look()).toEqual(needs('reviews', 1));
  expect(await her.open()).toEqual(needs('reviews', 1));
  const practice = await her.begin('practice', mixed);
  await her.addAnswers(practice, mixed.slice(4, 14)); // 10 mixed ones don't replace a review
  expect(await her.look()).toEqual(needs('reviews', 1));
  await her.answer(mixed[1]!, false, 'practice', practice);
  expect(await her.look()).toEqual(ready);
  await her.answer(mixed[2]!, false, 'practice', practice);
  expect(await her.look()).toEqual(ready);
  const replies = await Promise.all(Array.from({ length: 5 }, () => her.open()));
  for (const reply of replies) expect(reply).toEqual(replies[0]);
  expect(replies[0]).toMatchObject({ ready: false, last: { day: '2027-03-01', kind: 'sticker' } });
  expect(replies[0]).not.toHaveProperty('need');
  const { rows } = await owner.query('select count(*)::int as chests from learner.chests where user_id = any($1) and day = $2 group by user_id', [members, '2027-03-01']);
  expect(rows.every(({ chests }) => chests === 1)).toBe(true);
});

test.concurrent('a mock earns it with nothing right and a review still due, on the day it is graded, and one without an answer does not', async () => {
  const her = await newLearner('2027-02-27T12:00:00+08:00');
  await her.answer(logic[0]!, false, 'practice');
  her.setTime('2027-02-28T23:30:00+08:00');
  const { id, questions } = await her.ask<MockState>('POST', '/mocks', { id: randomUUID(), count: 50 });
  const { rows } = await owner.query<{ right: number }>(
    `select ${rightOption} as "right" from public.question_versions v where v.question_id = $1 and v.version = $2`,
    [questions[0]!.id, questions[0]!.version],
  );
  await her.ask('PUT', `/mocks/${id}/draft`, { changes: [{ questionId: questions[0]!.id, chosen: (rows[0]!.right % 4) + 1, ms: 1000, at: '2027-02-28T15:31:00.000Z' }] });
  her.setTime('2027-03-01T09:00:00+08:00'); // long after its time ran out
  expect(await her.look()).toEqual(needs('reviews', 1));
  expect(await her.ask('POST', `/mocks/${id}/finish`)).toMatchObject({ answered: 1, correct: 0 });
  expect(await her.look()).toEqual(ready);
  her.setTime('2027-03-02T09:00:00+08:00');
  expect(await her.look()).toMatchObject({ ready: false, need: { kind: 'reviews' } });

  const blank = await newLearner('2027-03-01T09:00:00+08:00');
  await owner.query(`insert into learner.surprises (user_id, kind, title, milestone) values ($1, 'treat', 'First mock', 'mock:1')`, [members.at(-1)]);
  const empty = await blank.ask<MockState>('POST', '/mocks', { id: randomUUID(), count: 50 });
  await blank.ask('POST', `/mocks/${empty.id}/finish`);
  expect(await blank.look()).toEqual(needs('mixed', 10));
});

test.concurrent('without a due review 10 mixed answers earn it, and none of one topic, a boss, a review or another day', async () => {
  const her = await newLearner('2027-03-01T23:59:59+08:00');
  await her.addAnswers(await her.begin('practice', mixed), mixed.slice(0, 9));
  expect(await her.look()).toEqual(needs('mixed', 1));
  her.setTime('2027-03-02T00:00:00+08:00');
  expect(await her.look()).toEqual(needs('mixed', 10));
  await Promise.all([['practice', logic], ['boss', logic], ['review', mixed]].map(async ([kind, questions]) =>
    her.addAnswers(await her.begin(kind as string, questions as Question[]), (questions as Question[]).slice(0, 10))));
  expect(await her.look()).toEqual(needs('mixed', 10));
  const practice = await her.begin('practice', mixed);
  await her.addAnswers(practice, mixed.slice(0, 6));
  const test = await her.begin('diagnostic', mixed);
  await her.addAnswers(test, mixed.slice(6, 9));
  expect(await her.look()).toEqual(needs('mixed', 1));
  await her.addAnswers(test, mixed.slice(9, 10));
  expect(await her.look()).toEqual(ready);
});

test.concurrent('on March 13 it is free and holds the note for that day, which comes on no other day', async () => {
  const her = await newLearner('2027-03-12T23:59:59+08:00');
  await her.addNote('For March 13', 'day:2027-03-13');
  await her.addNote('For any day');
  expect(await her.look()).toEqual(needs('mixed', 10)); // the rule of March 1, and nothing tells of the note
  await her.addAnswers(await her.begin('practice', mixed), mixed.slice(0, 10));
  expect((await her.open()).last).toMatchObject({ day: '2027-03-12', title: 'For any day' });
  her.setTime('2027-03-13T00:00:00+08:00');
  expect(await her.look()).toMatchObject({ ready: true });
  const replies = await Promise.all(Array.from({ length: 5 }, () => her.open()));
  for (const reply of replies) expect(reply.last).toMatchObject({ day: '2027-03-13', kind: 'note', title: 'For March 13' });
  her.setTime('2027-03-14T00:00:00+08:00');
  expect(await her.look()).toMatchObject({ ready: false, need: { kind: 'mixed', left: 10 } });
});

test.concurrent('March 13 without that note still holds something, and a note that missed its day stays closed', async () => {
  const [without, late] = await Promise.all([newLearner('2027-03-13T23:59:59+08:00'), newLearner('2027-03-13T23:59:59+08:00')]);
  expect((await without.open()).last).toMatchObject({ day: '2027-03-13', kind: 'sticker' });
  await late.addNote('For March 13', 'day:2027-03-13');
  expect(await late.look()).toEqual(ready);
  late.setTime('2027-03-14T00:00:00+08:00');
  await late.addAnswers(await late.begin('practice', mixed), mixed.slice(0, 10));
  expect((await late.open()).last).toMatchObject({ day: '2027-03-14', kind: 'sticker' });
});
