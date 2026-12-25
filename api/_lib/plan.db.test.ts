// The daily plan, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { nextStep } from '../../shared/plan.js';
import { today, type QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [her, other, full] = ['her', 'other', 'full'].map((name) => `test-${run}-plan-${name}`) as [string, string, string];
const members = [her, other, full];

let db: Db;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.connect();
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
});
afterAll(async () => {
  for (const table of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'lesson_progress', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** The app as this member uses it, with a clock of its own. */
function appFor(user: string, start: string) {
  let now = new Date(start);
  const app = createApp({ db, verifyToken: async () => user, signIn: new Hono(), clock: () => now, log: () => {} });
  const send = async (method: string, path: string, body?: object) => {
    const response = await app.request(`/api${path}`, { method, body: body && JSON.stringify(body) });
    expect(response.status).toBe(body && method === 'PUT' ? 204 : 200);
    return response;
  };
  return {
    setTime: (time: string) => (now = new Date(time)),
    today: async () => today.parse(await (await send('GET', '/today')).json()),
    finishLesson: (slug: string) => send('PUT', `/lessons/${slug}`, { step: 3, completed: true }),
    start: async (body: object) => (await (await send('POST', '/sessions', body)).json()) as QuizSession,
    answer: (session: string, body: object) => send('POST', `/sessions/${session}/answers`, body),
  };
}

/** `count` answers in one session, all at `time`. */
async function insertAnswers(user: string, count: number, time: string) {
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, finished_at)
       values (gen_random_uuid(), $1, 'practice', '[]', $3) returning id)
     insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, s.id, gen_random_uuid(), 1, 'x', 'x', 1, n % 2 = 0, 1000, $3 from s, generate_series(1, $2::int) n`,
    [user, count, time],
  );
}

/** What is left of 20 questions, worked out apart from the code. The day is given by its first and last moment. */
async function leftOn(day: string) {
  const { rows } = await owner.query<{ left: number }>(
    `select 20 - (select count(*) from learner.attempts where user_id = $1 and answered_at between $2 and $3)::int
       - coalesce((select sum(case lesson_slug when 'take-it-away' then 5 when 'which-way' then 6 else 1000 end)
           from learner.lesson_progress where user_id = $1 and completed_at between $2 and $3), 0)::int as left`,
    [her, `${day}T00:00:00+08:00`, `${day}T23:59:59.999+08:00`],
  );
  return rows[0]!.left;
}

test('the day ends at midnight in Manila, and only what she herself answers or finishes on it counts, once', async () => {
  const app = appFor(her, '2027-01-04T23:59:59+08:00');
  await insertAnswers(her, 3, '2027-01-04T23:59:59+08:00');
  await insertAnswers(her, 1, '2027-01-05T00:00:00+08:00');
  await insertAnswers(other, 7, '2027-01-04T23:59:59+08:00');
  await insertAnswers(other, 7, '2027-01-05T00:00:00+08:00');
  await app.finishLesson('take-it-away'); // 7 minutes, 5 questions
  expect((await app.today()).plan).toEqual({ size: 20, left: 12, lessonDone: true });
  expect(await leftOn('2027-01-04')).toBe(12);

  app.setTime('2027-01-05T00:00:00+08:00');
  await app.finishLesson('take-it-away'); // again, which is not a lesson of this day
  expect((await app.today()).plan).toEqual({ size: 20, left: 19, lessonDone: false });
  await app.finishLesson('which-way'); // 8 minutes, 6 questions
  expect((await app.today()).plan).toEqual({ size: 20, left: 13, lessonDone: true });

  const { id, questions } = await app.start({ id: randomUUID(), kind: 'practice', count: 1 });
  const answer = { id: randomUUID(), questionId: questions[0]!.id, chosen: 1, ms: 1000 };
  await app.answer(id, answer);
  expect((await app.today()).plan.left).toBe(12);
  await app.answer(id, answer);
  expect((await app.today()).plan.left).toBe(12);
  expect(await leftOn('2027-01-05')).toBe(12);
});

test('40 due reviews: the plan starts as many as her minutes allow, and the others wait', async () => {
  await owner.query(
    `insert into learner.mistakes (user_id, question_id, version, snapshot, chosen, due_on)
     select $1, q.id, q.version, '{"stem": "Seeded"}', 1, '2027-01-05' from public.questions q
     where q.status in ('checked', 'verified') and q.stimulus_id is null order by q.id limit 40`,
    [full],
  );
  const app = appFor(full, '2027-01-05T10:00:00+08:00');
  for (const [minutes, size] of [[15, 10], [45, 30], [30, 20]] as const) {
    await owner.query('update learner.members set daily_minutes = $2 where user_id = $1', [full, minutes]);
    const reply = await app.today();
    expect(reply).toMatchObject({ due: 40, plan: { size, left: size, lessonDone: false } });
    expect(nextStep(reply, null)).toEqual({ kind: 'reviews', count: size });
  }
  const { kind, questions } = await app.start({ id: randomUUID(), kind: 'review', count: 20 });
  expect([kind, questions.length]).toEqual(['review', 20]);
  await insertAnswers(full, 13, '2027-01-05T09:00:00+08:00');
  expect(nextStep(await app.today(), null)).toEqual({ kind: 'reviews', count: 7 });
  await insertAnswers(full, 13, '2027-01-05T09:30:00+08:00');
  expect(await app.today()).toMatchObject({ due: 40, plan: { left: 0 } });
});
