// The chart questions, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { mistakeDetail } from '../../../shared/mistakes.js';
import { quizSession, topicList, type Feedback } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const her = `test-${randomUUID().slice(0, 8)}-charts`;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
let db: Db;
let time = new Date('2027-01-05T10:00:00+08:00');
let app: ReturnType<typeof createApp>;

interface Row {
  id: string; slug: string; skill: string; stem: string; solution: string; stimulus: string;
  data: { alt: string } & Record<string, unknown>;
  options: { body: string; rationale: string; correct: boolean }[];
}
/** The bank's own rows, read as the owner. */
let bank: Row[];

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  app = createApp({ db, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });
  await owner.connect();
  await owner.query('insert into learner.members (user_id) values ($1)', [her]);
  const { rows } = await owner.query<Row>(
    `select q.id, q.slug, q.skill_id as skill, q.stem, q.solution, s.id as stimulus, s.data,
       (select jsonb_agg(jsonb_build_object('body', o.body, 'rationale', o.rationale, 'correct', o.is_correct)
          order by o.position) from public.question_options o where o.question_id = q.id) as options
     from public.questions q join public.stimuli s on s.id = q.stimulus_id
     where s.kind = 'chart' and q.status in ('checked', 'verified') order by q.id`,
  );
  bank = rows;
});
afterAll(async () => {
  for (const name of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${name} where user_id = $1`, [her]);
  await owner.end();
  await db.close();
});

const send = (path: string, body?: object) =>
  app.request(`/api${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: her }, body: body && JSON.stringify(body) });
const textOf = async (response: Response) => {
  expect(response.status).toBe(200);
  return response.text();
};
/** With everything the bank has about the chart, except its words. */
const stimulusOf = ({ data: { alt: _, ...data } }: Row) => ({ kind: 'chart', data });
const optionsOf = ({ options }: Row) => options.map(({ body }, i) => ({ position: i + 1, body, visual: null }));

/** Every key in a value, at any depth. */
const keysOf = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)]
    : [];
/** A reply before the answer has only public keys, and no text that helps to find it. */
function expectNoHint(reply: string): void {
  const allowed = [
    'id', 'kind', 'finishedAt', 'questions', 'feedback', 'version', 'topic', 'skill', 'stem', 'stimulus', 'options', 'position',
    'body', 'visual', 'data', 'title', 'paragraphs', 'caption', 'columns', 'rows',
    'type', 'xLabel', 'yLabel', 'unit', 'labels', 'series', 'name', 'values',
  ];
  expect(keysOf(JSON.parse(reply)).filter((key) => !allowed.includes(key))).toEqual([]);
  const secrets = bank.flatMap((q) => [q.slug, q.stimulus, q.data.alt, q.solution, ...q.options.map((o) => o.rationale)]);
  expect(secrets).toHaveLength(46 * 8);
  expect(secrets.filter((secret) => reply.includes(JSON.stringify(secret).slice(1, -1)))).toEqual([]);
}

test('the skills give all 46 chart questions as the bank has them, and nothing that hints at the answer', async () => {
  expect(bank).toHaveLength(46);
  expect(new Set(bank.map((q) => q.stimulus)).size).toBe(12);
  const replies = await Promise.all(
    [...new Set(bank.map((q) => q.skill))].map(async (skill) =>
      textOf(await send('/sessions', { id: randomUUID(), kind: 'practice', skill, count: 50 }))),
  );
  replies.forEach(expectNoHint);
  const given = replies.flatMap((reply) => quizSession.parse(JSON.parse(reply)).questions).filter((q) => q.stimulus?.kind === 'chart');
  expect(given.map((q) => q.id).sort()).toEqual(bank.map((q) => q.id));
  for (const row of bank) {
    const question = given.find((q) => q.id === row.id)!;
    expect(question).toMatchObject({ skill: row.skill, stem: row.stem });
    expect(question.stimulus).toEqual(stimulusOf(row));
    expect(question.options.toSorted((a, b) => a.position - b.position)).toEqual(optionsOf(row));
  }

  const { topics } = topicList.parse(JSON.parse(await textOf(await send('/topics'))));
  expect(topics.reduce((sum, topic) => sum + topic.live, 0)).toBe(1700);
  expect(topics.find(({ id }) => id === 'data-interpretation')!.live).toBe(100);
});

test('a missed one is complete in the notebook, also when the bank hides it, and "Retry" and its review open it', async () => {
  const q = bank[0]!;
  const answer = q.options.findIndex((o) => o.correct) + 1;
  const chosen = (answer % 4) + 1;
  const practice = { id: randomUUID(), kind: 'practice', skill: q.skill, count: 50 };
  await textOf(await send('/sessions', practice));
  const reply = await textOf(await send(`/sessions/${practice.id}/answers`, { id: randomUUID(), questionId: q.id, chosen, ms: 9000 }));
  expect(JSON.parse(reply) as Feedback).toMatchObject({ correct: false, chosen, answer });

  const detail = async (id: string) => {
    const text = await textOf(await send(`/mistakes/${id}`));
    expect(text).not.toContain(JSON.stringify(q.data.alt).slice(1, -1));
    expect(keysOf(JSON.parse(text))).not.toContain('alt');
    return mistakeDetail.parse(JSON.parse(text));
  };
  const before = await detail(q.id);
  expect(before.canRetry).toBe(true);
  expect(before.question).toMatchObject({ stem: q.stem, options: optionsOf(q) });
  expect(before.question.stimulus).toEqual(stimulusOf(q));
  expect(before.explanation).toMatchObject({ chosen, answer, solution: q.solution });

  const opens = async (change: object) => {
    const review = await textOf(await send('/sessions', { id: randomUUID(), kind: 'review', count: 50, ...change }));
    expectNoHint(review);
    const { questions } = quizSession.parse(JSON.parse(review));
    expect(questions.map((x) => x.id)).toEqual([q.id]);
    expect(questions[0]!.stimulus).toEqual(stimulusOf(q));
  };
  await opens({ question: q.id });
  time = new Date(`${before.dueOn}T10:00:00+08:00`);
  await opens({});

  // The same copy under an id that the bank does not have, as if the question was hidden.
  const hidden = randomUUID();
  await owner.query('update learner.mistakes set question_id = $3 where user_id = $1 and question_id = $2', [her, q.id, hidden]);
  const after = await detail(hidden);
  expect(after).toMatchObject({ state: 'retired', notice: 'withdrawn', canRetry: false, explanation: before.explanation });
  expect(after.question).toEqual({ ...before.question, id: hidden });
  expect((await send('/sessions', { id: randomUUID(), kind: 'review', question: hidden, count: 1 })).status).toBe(404);
});
