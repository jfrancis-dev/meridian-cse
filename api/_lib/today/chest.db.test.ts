// The chest of the day, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { stickers, type ChestState } from '../../../shared/chest.js';
import type { Today } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [her, other, collector, climber, chooser] = ['her', 'other', 'collector', 'climber', 'chooser'].map((name) => `test-${run}-chest-${name}`) as
  [string, string, string, string, string];
const members = [her, other, collector, climber, chooser];

let db: Db;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.connect();
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
});
afterAll(async () => {
  for (const table of ['chests', 'surprises', 'xp_events', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** The app as this member uses it, with a clock of its own. */
function appFor(user: string, start: string, database = db) {
  let now = new Date(start);
  const app = createApp({ db: database, verifyToken: async () => user, signIn: new Hono(), clock: () => now, log: () => {} });
  const ask = (method: string) => app.request('/api/chest', { method });
  const read = async (method: string) => {
    const response = await ask(method);
    expect(response.status).toBe(200);
    return (await response.json()) as ChestState;
  };
  /** Chooses her minutes a day, and returns what is left of the plan of today. */
  const choose = async (dailyMinutes: number) => {
    const headers = { 'content-type': 'application/json' };
    expect((await app.request('/api/me', { method: 'PATCH', headers, body: JSON.stringify({ dailyMinutes }) })).status).toBe(204);
    return ((await (await app.request('/api/today')).json()) as Today).plan.left;
  };
  return { setTime: (time: string) => (now = new Date(time)), ask, choose, look: () => read('GET'), open: () => read('POST') };
}

/** So many answers in one session, all at `time`. Twenty of them are the plan of a day. */
async function insertAnswers(user: string, count: number, time: string) {
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, finished_at)
       values (gen_random_uuid(), $1, 'practice', '[]', $3) returning id)
     insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, s.id, gen_random_uuid(), 1, 'x', 'x', 1, n % 2 = 0, 1000, $3 from s, generate_series(1, $2::int) n`,
    [user, count, time],
  );
}
async function addSurprise(user: string, title: string, milestone: string | null = null, kind = 'note') {
  await owner.query('insert into learner.surprises (user_id, kind, title, body, milestone) values ($1, $2, $3, $4, $5)', [
    user, kind, title, `About ${title}`, milestone,
  ]);
}
const addXp = (user: string, kind: string, ref: string, xp: number, time: string) =>
  owner.query('insert into learner.xp_events (user_id, kind, ref, xp, earned_at) values ($1, $2, $3, $4, $5)', [user, kind, ref, xp, time]);
/** How many chests this member has, and the titles of the surprises that were opened. */
async function saved(user: string) {
  const { rows } = await owner.query<{ chests: number; opened: string[] }>(
    `select (select count(*)::int from learner.chests where user_id = $1) as chests,
       array(select title from learner.surprises where user_id = $1 and opened_at is not null order by opened_at, title) as opened`,
    [user],
  );
  return rows[0]!;
}

test('one chest a day: closed before the plan is done, the same for five requests at once, and a new one the next day', async () => {
  const app = appFor(her, '2027-01-04T20:00:00+08:00');
  await addSurprise(her, 'One');
  await addSurprise(her, 'Two', null, 'treat');
  await insertAnswers(her, 19, '2027-01-04T19:00:00+08:00');
  expect([await app.look(), await app.open()]).toEqual([{ ready: false, last: null }, { ready: false, last: null }]);
  expect(await saved(her)).toEqual({ chests: 0, opened: [] });

  await insertAnswers(her, 1, '2027-01-04T19:30:00+08:00');
  await addXp(her, 'lesson', 'which-way', 40, '2027-01-04T00:00:00+08:00');
  await addXp(her, 'review', 'a:1', 20, '2027-01-04T23:59:59+08:00');
  await addXp(her, 'review', 'b:1', 20, '2027-01-04T19:00:00+08:00');
  await addXp(her, 'mastered', 'c:1', 50, '2027-01-04T19:00:00+08:00');
  await addXp(her, 'review', 'd:1', 20, '2027-01-03T23:59:59+08:00'); // another day
  expect(await app.look()).toEqual({ ready: true, last: null }); // and not that a surprise waits, or which
  const replies = await Promise.all(Array.from({ length: 5 }, () => app.open()));
  const { opened } = await saved(her);
  expect(opened).toHaveLength(1);
  expect(replies[0]).toEqual({
    ready: false,
    last: {
      day: '2027-01-04', kind: opened[0] === 'One' ? 'note' : 'treat', title: opened[0], body: `About ${opened[0]}`, sticker: null,
      recap: { lessons: ['Which way does it run?'], reviews: 2, mastered: 1 },
    },
  });
  for (const reply of replies) expect(reply).toEqual(replies[0]);

  await insertAnswers(her, 25, '2027-01-04T21:00:00+08:00');
  expect([await app.open(), await app.look()]).toEqual([replies[0], replies[0]]);
  expect(await saved(her)).toEqual({ chests: 1, opened });

  app.setTime('2027-01-05T00:00:00+08:00');
  expect(await app.open()).toEqual(replies[0]); // the day is new, and its plan isn't done
  await insertAnswers(her, 20, '2027-01-05T00:00:00+08:00');
  expect(await app.look()).toEqual({ ...replies[0], ready: true });
  const next = await app.open();
  expect(next.last).toMatchObject({ day: '2027-01-05', recap: { lessons: [], reviews: 0, mastered: 0 } });
  expect([next.last!.title, opened[0]].sort()).toEqual(['One', 'Two']);
  expect((await saved(her)).chests).toBe(2);
});

test('no chest is empty: without a surprise it holds a sticker, and 24 in a row differ', async () => {
  // 23 days, each with the sticker that the app gives after those before it.
  await owner.query(
    `insert into learner.chests (user_id, day, sticker, opened_at)
     select $1, '2027-01-01'::date + n::int - 1, sticker, '2027-01-01' from unnest($2::text[]) with ordinality as s (sticker, n)`,
    [collector, stickers.slice(0, 23).map(({ id }) => id)],
  );
  await addSurprise(collector, 'Not yet', 'level:33');
  const app = appFor(collector, '2027-01-24T12:00:00+08:00');
  await insertAnswers(collector, 20, '2027-01-24T11:00:00+08:00');
  const last = stickers[23]!;
  const expected = { ready: false, last: { day: '2027-01-24', kind: 'sticker', title: last.name, body: null, sticker: last.id } };
  expect(await app.open()).toMatchObject(expected);
  const { rows } = await owner.query('select count(distinct sticker)::int as different from learner.chests where user_id = $1', [collector]);
  expect(rows[0].different).toBe(24);
  // Then they start again.
  app.setTime('2027-01-25T12:00:00+08:00');
  await insertAnswers(collector, 20, '2027-01-25T11:00:00+08:00');
  expect((await app.open()).last!.sticker).toBe(stickers[0]!.id);
  expect((await saved(collector)).opened).toEqual([]);
});

test('a reached milestone comes first, others never show, and a failure halfway saves nothing', async () => {
  await addSurprise(climber, 'Any day');
  await addSurprise(climber, 'Level 2', 'level:2');
  await addSurprise(climber, 'Level 3', 'level:3');
  await addSurprise(climber, 'Two days', 'streak:2');
  await addSurprise(climber, 'Logic', 'boss:logic');
  await addSurprise(climber, 'Typo', 'levl:1');
  await insertAnswers(climber, 20, '2027-01-04T11:00:00+08:00');
  await addXp(climber, 'mock', 'x', 25, '2027-01-04T11:00:00+08:00'); // SG 2

  const failing: Db = {
    ...db,
    withUser: (user, work) => db.withUser(user, (tx, member) => work(new Proxy(tx, {
      get: (target, name) => name !== 'query' ? Reflect.get(target, name) : (sql: string, values?: unknown[]) =>
        sql.startsWith('insert into learner.chests') ? Promise.reject(new Error('lost')) : target.query(sql, values),
    }), member)),
  };
  expect((await appFor(climber, '2027-01-04T12:00:00+08:00', failing).ask('POST')).status).toBe(503);
  expect(await saved(climber)).toEqual({ chests: 0, opened: [] });

  const app = appFor(climber, '2027-01-04T12:00:00+08:00');
  const given = [(await app.open()).last!.title];
  // A streak of two days. On the third day she has beaten the boss too, and on the last nothing is left for her.
  for (const day of ['05', '06', '07', '08']) {
    app.setTime(`2027-01-${day}T12:00:00+08:00`);
    await insertAnswers(climber, 20, `2027-01-${day}T11:00:00+08:00`);
    if (day === '06') await addXp(climber, 'boss', 'logic', 1, '2027-01-06T11:00:00+08:00');
    if (day === '05') expect(JSON.stringify(await app.look())).not.toMatch(/Level 3|Two days|Any day|Typo/);
    given.push((await app.open()).last!.title);
  }
  expect(given).toEqual(['Level 2', 'Two days', 'Logic', 'Any day', stickers[0]!.name]);
});

test('fewer minutes finish the plan of today, more go on with it without a second chest, and only her own row changes', async () => {
  const app = appFor(chooser, '2027-01-04T20:00:00+08:00');
  await insertAnswers(chooser, 12, '2027-01-04T19:00:00+08:00');
  expect(await app.look()).toEqual({ ready: false, last: null });
  expect(await app.choose(15)).toBe(0);
  expect(await app.look()).toEqual({ ready: true, last: null });
  const opened = await app.open();
  expect(opened).toMatchObject({ ready: false, last: { day: '2027-01-04' } });
  expect(await app.choose(45)).toBe(18);
  expect([await app.look(), await app.open()]).toEqual([opened, opened]);
  expect(await app.choose(15)).toBe(0);
  expect([await app.look(), await app.open()]).toEqual([opened, opened]);
  expect((await saved(chooser)).chests).toBe(1);
  const { rows } = await owner.query('select user_id, daily_minutes from learner.members where user_id = any($1)', [members]);
  expect(Object.fromEntries(rows.map((row) => [row.user_id, row.daily_minutes])))
    .toEqual(Object.fromEntries(members.map((user) => [user, user === chooser ? 15 : 30])));
});

test('nobody else sees her chests, and the app can neither change nor delete one', async () => {
  await owner.query(`insert into learner.chests (user_id, day, sticker, opened_at) values ($1, '2026-12-01', 'star-lined', '2026-12-01')`, [her]);
  expect(await appFor(other, '2027-01-04T20:00:00+08:00').look()).toEqual({ ready: false, last: null });
  const count = (user: string) => db.withUser(user, async (tx) => (await tx.query('select 1 from learner.chests')).rowCount);
  expect(await count(other)).toBe(0);
  expect(await count(her)).toBeGreaterThan(0);
  const insert = `insert into learner.chests (user_id, day, sticker, opened_at) values ('${her}', '2026-12-02', 'star-lined', '2026-12-02')`;
  for (const sql of [`update learner.chests set sticker = 'x' where false`, 'delete from learner.chests where false', insert])
    await expect(db.withUser(other, (tx) => tx.query(sql)), sql).rejects.toMatchObject({ code: '42501' });
  for (const method of ['GET', 'POST']) {
    const response = await appFor(`test-${run}-chest-stranger`, '2027-01-04T20:00:00+08:00').ask(method);
    expect([response.status, (await response.json()).error]).toEqual([403, 'not_member']);
  }
});
