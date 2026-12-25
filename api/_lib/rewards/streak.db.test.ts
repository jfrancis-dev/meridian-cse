// The days that count, and /me, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { me } from '../../../shared/api.js';
import { createApp } from '../app.js';
import { createDb } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [her, other] = [`test-${run}-streak-her`, `test-${run}-streak-other`];
const db = createDb(DATABASE_URL!);
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
let time: Date;
const app = createApp({ db, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });

beforeAll(async () => {
  await owner.connect();
  await owner.query('insert into learner.members (user_id) values ($1), ($2)', [her, other]);
});
afterAll(async () => {
  for (const table of ['attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [[her, other]]);
  await owner.end();
  await db.close();
});

/** Saves so many answers at this time in Manila. Every second one is wrong. */
async function answers(count: number, at: string, user = her) {
  const session = randomUUID();
  await owner.query(`insert into learner.sessions (id, user_id, kind, items) values ($1, $2, 'practice', '[]')`, [session, user]);
  await owner.query(
    `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, $2, gen_random_uuid(), 1, 't', 's', 1, n % 2 = 0, 1000, $3 from generate_series(1, $4::int) n`,
    [user, session, new Date(`${at}+08:00`), count],
  );
}
async function streakAt(at: string, user = her) {
  time = new Date(`${at}+08:00`);
  const response = await app.request('/api/me', { headers: { authorization: user } });
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(me.parse(body)).toEqual(body);
  const { days, longest, rested } = me.parse(body).streak!;
  return [days, longest, rested];
}

test('a day counts after 5 answers, right or wrong, by the date in Manila', async () => {
  expect(await streakAt('2027-01-04T12:00:00')).toEqual([0, 0, 0]);
  await answers(4, '2027-01-04T23:59:59.999');
  await answers(4, '2027-01-05T00:00:00');
  expect(await streakAt('2027-01-05T12:00:00')).toEqual([0, 0, 0]);
  await answers(1, '2027-01-05T23:59:59.999');
  expect(await streakAt('2027-01-05T23:59:59.999')).toEqual([1, 1, 0]);
  await answers(5, '2027-01-06T00:00:00');
  expect(await streakAt('2027-01-06T00:00:00')).toEqual([2, 2, 0]);
  // A day after today, as the clock of the test stands, does not count.
  expect(await streakAt('2027-01-05T23:59:59.999')).toEqual([1, 1, 0]);
  expect(await streakAt('2027-01-09T00:00:00')).toEqual([2, 2, 2]);
  expect(await streakAt('2027-01-10T00:00:00')).toEqual([0, 2, 0]);
  expect(await streakAt('2027-01-06T12:00:00', other)).toEqual([0, 0, 0]);
});
