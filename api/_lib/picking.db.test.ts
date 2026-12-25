// Which questions she gets, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-pick-her`;
const other = `test-${run}-pick-other`;
const members = [her, other];
const now = new Date('2027-01-05T10:00:00+08:00');

let db: Db;
let app: ReturnType<typeof createApp>;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  app = createApp({ db, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => now, log: () => {} });
  await owner.connect();
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
});
afterAll(async () => {
  for (const table of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

const send = (path: string, body: object | null = null, user = her) =>
  app.request(`/api${path}`, { method: body ? 'POST' : 'GET', headers: { authorization: user }, body: body && JSON.stringify(body) });
async function json<T>(response: Response): Promise<T> {
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

// Written apart from the code: every live question except those with a chart.
const allowed = `from public.questions q left join public.stimuli s on s.id = q.stimulus_id
  where q.status in ('checked', 'verified') and s.kind is distinct from 'chart'`;

test('a practice takes 60% from the skills that she misses now, not from what she or another member missed before', async () => {
  const { rows } = await owner.query<{ skill: string }>(
    `select q.skill_id as skill ${allowed} group by 1 having count(*) >= 10 order by 1 limit 11`,
  );
  const skills = rows.map((r) => r.skill);
  const [weak, better, others] = [skills.slice(0, 5), skills[5]!, skills.slice(6)];
  /** `count` answers in each of these skills, one minute apart, up to `daysAgo`. */
  const answers = (user: string, skills: string[], count: number, correct: boolean, daysAgo: number) =>
    skills.map((skill) => ({ user, skill, count, correct, daysAgo }));
  const sessions = { [her]: randomUUID(), [other]: randomUUID() };
  await owner.query(
    `insert into learner.sessions (id, user_id, kind, items) select value::uuid, key, 'practice', '[]' from jsonb_each_text($1)`,
    [sessions],
  );
  await owner.query(
    `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), a."user", ($2::jsonb->>a."user")::uuid, gen_random_uuid(), 1, 'x', a.skill, 1, a.correct, 1000,
       $3::timestamptz - a."daysAgo" * interval '1 day' - n * interval '1 minute'
     from jsonb_to_recordset($1) a("user" text, skill text, count int, correct boolean, "daysAgo" int), generate_series(1, a.count) n`,
    [
      JSON.stringify([
        ...answers(her, weak, 2, false, 5),
        // All 50 answers, or the oldest 10, would make this one of her weakest. The last 10 don't.
        ...answers(her, [better], 40, false, 9), ...answers(her, [better], 10, true, 1),
        ...answers(other, others, 10, false, 1),
      ]),
      JSON.stringify(sessions), now,
    ],
  );
  for (const [count, least] of [[10, 6], [50, 30]] as const) {
    const { questions } = await json<QuizSession>(await send('/sessions', { id: randomUUID(), kind: 'practice', count }));
    expect(new Set(questions.map((q) => q.id)).size).toBe(count);
    expect(questions.filter((q) => weak.includes(q.skill)).length).toBeGreaterThanOrEqual(least);
  }
});
