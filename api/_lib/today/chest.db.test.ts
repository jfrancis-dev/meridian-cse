// The chest of the day and the treats, through the real app, against the Neon development branch as cse_app.
// The tests run side by side, so each has its own members.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import { stickers, type ChestState } from '../../../shared/chest.js';
import type { Today } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const names = ['her', 'other', 'collector', 'climber', 'chooser', 'reader', 'loser', 'guarded'] as const;
const members = names.map((name) => `test-${run}-chest-${name}`);
const [her, other, collector, climber, chooser, reader, loser, guarded] = members as [string, string, string, string, string, string, string, string];

// Many days one after the other, and all tests share the connections.
vi.setConfig({ testTimeout: 40_000 });

let db: Db;
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 5 });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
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
  const ask = (method: string, path = '/chest') => app.request(`/api${path}`, { method });
  const read = async (method: string, path?: string) => {
    const response = await ask(method, path);
    expect(response.status).toBe(200);
    return (await response.json()) as ChestState;
  };
  /** Chooses her minutes a day, and returns what is left of the plan of today. */
  const choose = async (dailyMinutes: number) => {
    const headers = { 'content-type': 'application/json' };
    expect((await app.request('/api/me', { method: 'PATCH', headers, body: JSON.stringify({ dailyMinutes }) })).status).toBe(204);
    return ((await (await app.request('/api/today')).json()) as Today).plan.left;
  };
  return { setTime: (time: string) => (now = new Date(time)), ask, choose, look: () => read('GET'), open: () => read('POST'), openTreat: (id: string) => read('POST', `/treats/${id}`) };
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
let surprises = 0;
/** They open in the order in which they are added here. Returns the id. */
async function addSurprise(user: string, title: string, milestone: string | null = null, kind = 'note') {
  const id = `${String(++surprises).padStart(8, '0')}${randomUUID().slice(8)}`;
  await owner.query('insert into learner.surprises (id, user_id, kind, title, body, milestone) values ($1, $2, $3, $4, $5, $6)', [
    id, user, kind, title, `About ${title}`, milestone,
  ]);
  return id;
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

test.concurrent('one chest a day: closed before the plan is done, the same for five requests at once, and a new one the next day', async () => {
  const app = appFor(her, '2027-01-04T20:00:00+08:00');
  const closed = { ready: false, last: null, need: { kind: 'plan' } };
  await addSurprise(her, 'One');
  await addSurprise(her, 'Two');
  await insertAnswers(her, 19, '2027-01-04T19:00:00+08:00');
  expect([await app.look(), await app.open()]).toEqual([closed, closed]);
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
  expect(opened).toEqual(['One']);
  expect(replies[0]).toEqual({
    ready: false,
    last: {
      day: '2027-01-04', kind: 'note', title: 'One', body: 'About One', sticker: null,
      recap: { lessons: ['Which way does it run?'], reviews: 2, mastered: 1 },
    },
  });
  for (const reply of replies) expect(reply).toEqual(replies[0]);

  await insertAnswers(her, 25, '2027-01-04T21:00:00+08:00');
  expect([await app.open(), await app.look()]).toEqual([replies[0], replies[0]]);
  expect(await saved(her)).toEqual({ chests: 1, opened });

  app.setTime('2027-01-05T00:00:00+08:00');
  expect(await app.open()).toEqual({ ...replies[0], need: { kind: 'plan' } }); // the day is new, and its plan isn't done
  await insertAnswers(her, 20, '2027-01-05T00:00:00+08:00');
  expect(await app.look()).toEqual({ ...replies[0], ready: true });
  const next = await app.open();
  // No second note so soon.
  expect(next.last).toMatchObject({ day: '2027-01-05', kind: 'sticker', title: stickers[0]!.name, recap: { lessons: [], reviews: 0, mastered: 0 } });
  expect((await saved(her)).chests).toBe(2);
});

test.concurrent('no chest is empty: without a surprise it holds a sticker, and 24 in a row differ', async () => {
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

test.concurrent('chests 1, 5 and 9 hold the notes in their order, the others a theme or sticker, and nothing comes twice', async () => {
  for (const title of ['First', 'Second', 'Third']) await addSurprise(reader, title);
  await addSurprise(reader, 'A theme', null, 'theme');
  await addSurprise(reader, 'A sticker of his own', null, 'sticker');
  await addSurprise(reader, 'Without a milestone', null, 'treat'); // it stays closed
  const app = appFor(reader, '2027-01-04T12:00:00+08:00');
  const given: string[] = [];
  const days = Array.from({ length: 14 }, (_, n) => `2027-01-${String(4 + n).padStart(2, '0')}`);
  await Promise.all(days.map((day) => insertAnswers(reader, 20, `${day}T11:00:00+08:00`)));
  for (const day of days.slice(0, 13)) {
    app.setTime(`${day}T12:00:00+08:00`);
    const { last } = await app.open();
    expect(last).toMatchObject({ day, title: expect.stringMatching(/./) });
    given.push(last!.title);
  }
  const own = stickers.map(({ name }) => name);
  expect(given).toEqual([
    'First', 'A theme', 'A sticker of his own', own[0], 'Second', own[1], own[2], own[3], 'Third', own[4], own[5], own[6], own[7],
  ]);
  // One that is added later, when none of the three newest chests held a note.
  await addSurprise(reader, 'Later');
  app.setTime('2027-01-17T12:00:00+08:00');
  expect((await app.open()).last!.title).toBe('Later');
});

test.concurrent('a treat opens only at its milestone, beside the chest, one at a time, and nothing tells of the others', async () => {
  const [level3, mock, level2, twoDays, boss, typo, special, plain, stranger] = (await Promise.all([
    addSurprise(climber, 'Level 3', 'level:3', 'treat'),
    addSurprise(climber, 'First mock', 'mock:1', 'treat'),
    addSurprise(climber, 'Level 2', 'level:2', 'treat'),
    addSurprise(climber, 'Two days', 'streak:2', 'treat'),
    addSurprise(climber, 'Logic', 'boss:logic', 'treat'),
    addSurprise(climber, 'Typo', 'levl:1', 'treat'),
    addSurprise(climber, 'Another day', 'day:2027-03-13'),
    addSurprise(climber, 'No milestone', null, 'treat'),
    addSurprise(other, 'Of another', 'level:1', 'treat'),
  ])) as [string, string, string, string, string, string, string, string, string];
  await addSurprise(climber, 'Any day');
  await insertAnswers(climber, 20, '2027-01-04T11:00:00+08:00');
  const app = appFor(climber, '2027-01-04T12:00:00+08:00');
  expect(await app.look()).toEqual({ ready: true, last: null });
  const refused = async (ids: string[]) => {
    await Promise.all(ids.map(async (id) => {
      const response = await app.ask('POST', `/treats/${id}`);
      expect([response.status, { ...(await response.json()), requestId: '' }], id).toEqual([404, { error: 'not_found', requestId: '' }]);
    }));
  };
  await refused([level3, mock, level2, twoDays, boss, typo, special, plain, stranger, randomUUID(), 'no-uuid']);
  expect((await saved(climber)).opened).toEqual([]);

  // Two at once, also on a day whose chest is open.
  await addXp(climber, 'mock', 'x', 25, '2027-01-04T11:00:00+08:00'); // SG 2, and her first mock
  expect((await app.open()).last!.title).toBe('Any day');
  expect(await app.look()).toMatchObject({ ready: false, treat: mock });
  const replies = await Promise.all(Array.from({ length: 5 }, () => app.openTreat(mock)));
  for (const reply of replies) expect(reply).toEqual(replies[0]);
  expect(replies[0]).toMatchObject({ treat: level2, treats: [{ title: 'First mock', body: 'About First mock', openedOn: '2027-01-04' }] });
  expect(JSON.stringify(replies[0])).not.toMatch(/Level|Two days|Logic|Typo|Another day|No milestone/);
  expect(await saved(climber)).toEqual({ chests: 1, opened: ['Any day', 'First mock'] });

  // It waits, however many days, and uses up no chest.
  app.setTime('2027-01-07T12:00:00+08:00');
  expect(await app.look()).toMatchObject({ ready: false, treat: level2 });
  const second = await app.openTreat(level2);
  expect(second.treats!.map(({ title, openedOn }) => [title, openedOn])).toEqual([['Level 2', '2027-01-07'], ['First mock', '2027-01-04']]);
  expect(second).not.toHaveProperty('treat');
  await Promise.all(['07', '08'].map((day) => insertAnswers(climber, 20, `2027-01-${day}T11:00:00+08:00`)));
  app.setTime('2027-01-08T12:00:00+08:00');
  await addXp(climber, 'boss', 'logic', 1, '2027-01-08T11:00:00+08:00');
  expect(await app.look()).toMatchObject({ ready: true, treat: twoDays });
  expect((await app.openTreat(twoDays)).treat).toBe(boss);
  expect((await app.openTreat(boss)).treats).toHaveLength(4);
  await refused([level3, typo, special, plain, stranger]);
  const end = await app.look();
  expect(end).not.toHaveProperty('treat');
  expect(end.treats).toHaveLength(4);
  expect((await saved(climber)).chests).toBe(1);
});

test.concurrent('a chest or a treat that fails halfway saves nothing', async () => {
  const treat = await addSurprise(loser, 'A treat', 'mock:1', 'treat');
  await addSurprise(loser, 'A note');
  await addXp(loser, 'mock', 'x', 25, '2027-01-02T11:00:00+08:00');
  await insertAnswers(loser, 20, '2027-01-02T11:00:00+08:00');
  const failing = (start: string): Db => ({
    ...db,
    withUser: (user, work) => db.withUser(user, (tx, member) => work(new Proxy(tx, {
      get: (target, name) => name !== 'query' ? Reflect.get(target, name) : (sql: string, values?: unknown[]) =>
        sql.trimStart().startsWith(start) ? Promise.reject(new Error('lost')) : target.query(sql, values),
    }), member)),
  });
  const at = '2027-01-02T12:00:00+08:00';
  expect((await appFor(loser, at, failing('insert into learner.chests')).ask('POST')).status).toBe(503);
  expect(await saved(loser)).toEqual({ chests: 0, opened: [] });
  // After the treat is marked: the list of her treats.
  expect((await appFor(loser, at, failing('select title, body')).ask('POST', `/treats/${treat}`)).status).toBe(503);
  expect(await saved(loser)).toEqual({ chests: 0, opened: [] });
});

test.concurrent('fewer minutes finish the plan of today, more go on with it without a second chest, and only her own row changes', async () => {
  const app = appFor(chooser, '2027-01-04T20:00:00+08:00');
  await insertAnswers(chooser, 12, '2027-01-04T19:00:00+08:00');
  expect(await app.look()).toEqual({ ready: false, last: null, need: { kind: 'plan' } });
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

test.concurrent('nobody else sees her chests, and the app can neither change nor delete one', async () => {
  await owner.query(`insert into learner.chests (user_id, day, sticker, opened_at) values ($1, '2026-12-01', 'star-lined', '2026-12-01')`, [guarded]);
  expect(await appFor(other, '2027-01-04T20:00:00+08:00').look()).toMatchObject({ ready: false, last: null });
  const count = (user: string) => db.withUser(user, async (tx) => (await tx.query('select 1 from learner.chests')).rowCount);
  expect(await count(other)).toBe(0);
  expect(await count(guarded)).toBe(1);
  const insert = `insert into learner.chests (user_id, day, sticker, opened_at) values ('${guarded}', '2026-12-02', 'star-lined', '2026-12-02')`;
  for (const sql of [`update learner.chests set sticker = 'x' where false`, 'delete from learner.chests where false', insert])
    await expect(db.withUser(other, (tx) => tx.query(sql)), sql).rejects.toMatchObject({ code: '42501' });
  for (const method of ['GET', 'POST']) {
    const response = await appFor(`test-${run}-chest-stranger`, '2027-01-04T20:00:00+08:00').ask(method);
    expect([response.status, (await response.json()).error]).toEqual([403, 'not_member']);
  }
});
