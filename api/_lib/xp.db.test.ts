// Awards, against the Neon development branch as the real cse_app login.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { XpKind } from '../../shared/xp.js';
import { createDb } from './db.js';
import { award } from './xp.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-xp-her`;
const other = `test-${run}-xp-other`;
const now = new Date('2027-01-05T02:00:00.000Z');
const db = createDb(DATABASE_URL!);
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  await owner.connect();
  await owner.query('insert into learner.members (user_id) values ($1), ($2)', [her, other]);
});
afterAll(async () => {
  for (const table of ['xp_events', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [[her, other]]);
  await owner.end();
  await db.close();
});

/** Each call is a transaction of its own. */
const pay = (user: string, kind: XpKind, ref: string, difficulty?: number) =>
  db.withUser(user, (tx) => award(tx, user, kind, ref, now, difficulty));
const rows = async (ref: string) =>
  (await owner.query('select user_id, kind, ref, xp, earned_at from learner.xp_events where ref = $1 order by user_id, kind', [ref])).rows;

test.each<[XpKind, number, number | undefined]>([
  ['correct', 10, 3], ['correct', 15, 4], ['review', 20, 5], ['mastered', 50, undefined], ['lesson', 40, undefined],
  ['reason', 5, undefined], ['boss', 75, undefined], ['mock', 100, undefined],
])('"%s" pays %i once, also when sent 5 times at once', async (kind, xp, difficulty) => {
  const ref = `${randomUUID()}:x`;
  const paid = await Promise.all(Array.from({ length: 5 }, () => pay(her, kind, ref, difficulty)));
  expect(paid.sort((a, b) => a - b)).toEqual([0, 0, 0, 0, xp]);
  expect(await pay(her, kind, ref, difficulty)).toBe(0);
  expect(await rows(ref)).toEqual([{ user_id: her, kind, ref, xp, earned_at: now }]);
});

test('a reference in capitals and in small letters pays once', async () => {
  const ref = randomUUID();
  expect([await pay(her, 'correct', ref.toUpperCase()), await pay(her, 'correct', ref)]).toEqual([10, 0]);
  expect(await rows(ref)).toHaveLength(1);
});

test('another kind, and another member, are paid separately for the same reference', async () => {
  const ref = randomUUID();
  expect(await Promise.all([pay(her, 'correct', ref), pay(her, 'reason', ref), pay(other, 'correct', ref)])).toEqual([10, 5, 10]);
  expect((await rows(ref)).map((row) => [row.user_id, row.kind])).toEqual([[her, 'correct'], [her, 'reason'], [other, 'correct']]);
});

test('if the transaction fails later, nothing is paid, and the same award can still be paid', async () => {
  const ref = randomUUID();
  const failed = db.withUser(her, async (tx) => {
    expect(await award(tx, her, 'boss', ref, now)).toBe(75);
    throw new Error('later');
  });
  await expect(failed).rejects.toThrow('later');
  expect(await rows(ref)).toEqual([]);
  expect(await pay(her, 'boss', ref)).toBe(75);
});

test('the database refuses an award for someone else', async () => {
  const ref = randomUUID();
  await expect(db.withUser(her, (tx) => award(tx, other, 'mock', ref, now))).rejects.toMatchObject({ code: '42501' });
  expect(await rows(ref)).toEqual([]);
});
