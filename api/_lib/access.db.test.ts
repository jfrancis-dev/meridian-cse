// Runs against the Neon development branch as the real cse_app login.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-her`;
const other = `test-${run}-other`;
const stranger = `test-${run}-stranger`; // has an account, but is not a member
const tables = [
  'sessions', 'attempts', 'mistakes', 'lesson_progress', 'xp_events', 'surprises', 'reports',
  'mistake_changes',
];

let db: Db;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
const sessionId = randomUUID();
const questionId = randomUUID();

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.connect();
  await owner.query('insert into learner.members (user_id) values ($1), ($2)', [her, other]);
  await owner.query(`insert into learner.surprises (user_id, kind, title) values ($1, 'note', 'Hi')`, [her]);
  // One row of everything for her, written the way the API will write it.
  await db.withUser(her, async (tx) => {
    await tx.query(`insert into learner.sessions (id, user_id, kind, items) values ($1, $2, 'practice', '[]')`, [sessionId, her]);
    await tx.query(
      `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms)
       values ($1, $2, $3, $4, 1, 't', 's', 1, false, 1000)`,
      [randomUUID(), her, sessionId, questionId],
    );
    await tx.query(`insert into learner.mistakes (user_id, question_id, version, snapshot, chosen) values ($1, $2, 1, '{}', 1)`, [her, questionId]);
    await tx.query(`insert into learner.lesson_progress (user_id, lesson_slug) values ($1, 'x')`, [her]);
    await tx.query(`insert into learner.xp_events (user_id, kind, ref, xp) values ($1, 'correct', 'q', 10)`, [her]);
    await tx.query(`insert into learner.reports (id, user_id, question_id, version, reason) values ($1, $2, $3, 1, 'other')`, [randomUUID(), her, questionId]);
    await tx.query(`insert into learner.mistake_changes (user_id, question_id, kind, changed_at) values ($1, $2, 'hidden', now())`, [her, questionId]);
  });
});

afterAll(async () => {
  for (const table of ['reports', 'surprises', 'xp_events', 'lesson_progress', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [[her, other]]);
  await owner.end();
  await db.close();
});

const count = (userId: string, table: string) =>
  db.withUser(userId, async (tx) =>
    Number((await tx.query(`select count(*) from learner.${table}`)).rows[0].count),
  );

describe('one user cannot reach another', () => {
  test.each(tables)('%s: she sees her row, the other account sees none', async (table) => {
    expect(await count(her, table)).toBe(1);
    expect(await count(other, table)).toBe(0);
  });

  test('each sees only their own membership', async () => {
    expect(await count(her, 'members')).toBe(1);
    expect(await count(other, 'members')).toBe(1);
  });

  test('the other account cannot change her rows or write as her', async () => {
    const changed = await db.withUser(other, async (tx) => [
      (await tx.query(`update learner.mistakes set note = 'x' where user_id = $1`, [her])).rowCount,
      (await tx.query(`update learner.sessions set finished_at = now() where id = $1`, [sessionId])).rowCount,
      (await tx.query(`update learner.members set daily_minutes = 1 where user_id = $1`, [her])).rowCount,
    ]);
    expect(changed).toEqual([0, 0, 0]);
    await expect(
      db.withUser(other, (tx) =>
        tx.query(`insert into learner.xp_events (user_id, kind, ref, xp) values ($1, 'mock', 'x', 100)`, [her]),
      ),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      db.withUser(other, (tx) =>
        tx.query(
          `insert into learner.mistake_changes (user_id, question_id, kind, changed_at) values ($1, $2, 'restored', now())`,
          [her, questionId],
        ),
      ),
    ).rejects.toMatchObject({ code: '42501' });
  });
});

describe('withUser', () => {
  test('refuses someone who is not a member, without running anything', async () => {
    let ran = false;
    await expect(db.withUser(stranger, async () => (ran = true))).rejects.toMatchObject({ code: 'not_member' });
    expect(ran).toBe(false);
  });

  test('an error halfway saves nothing', async () => {
    await expect(
      db.withUser(her, async (tx) => {
        await tx.query(`insert into learner.lesson_progress (user_id, lesson_slug) values ($1, 'half')`, [her]);
        throw new Error('crash');
      }),
    ).rejects.toThrow('crash');
    expect(await count(her, 'lesson_progress')).toBe(1);
  });

  test('the user id does not leak to the next use of a pooled connection', async () => {
    // One query for everything, so it runs on one connection, with the id of that connection.
    const look = `select pg_backend_pid() as pid,
      ${['members', ...tables].map((t) => `(select count(*) from learner.${t})`).join(' + ')} as seen`;
    // Straight to the database: Neon's pooler may use another connection after each commit.
    const direct = createDb(DATABASE_URL!.replace('-pooler.', '.'));
    try {
      let pooled!: pg.PoolClient;
      const inside = await direct.withUser(her, async (tx) => {
        pooled = tx;
        return (await tx.query(look)).rows[0];
      });
      expect(Number(inside.seen)).toBe(1 + tables.length);
      // The same connection, back in the pool, with no user set.
      const after = (await pooled.query(look)).rows[0];
      expect(after).toEqual({ pid: inside.pid, seen: '0' });
    } finally {
      await direct.close();
    }
  });

  test('a connection that drops while in use is a normal failure, and is replaced', async () => {
    let dropped!: pg.PoolClient;
    await expect(
      db.withUser(her, async (tx) => {
        dropped = tx;
        await tx.query(`insert into learner.lesson_progress (user_id, lesson_slug) values ($1, 'drop')`, [her]);
        // On its own tick, like a real drop: with no listener, this ends the process.
        await new Promise<void>((resolve) => {
          setImmediate(() => {
            setImmediate(resolve);
            tx.emit('error', new Error('connection lost'));
          });
        });
      }),
    ).rejects.toThrow('connection lost');
    const next = await db.withUser(her, async (tx) => ({
      same: tx === dropped,
      rows: (await tx.query('select 1 from learner.lesson_progress')).rowCount,
    }));
    expect(next).toEqual({ same: false, rows: 1 });
  });

  test('a commit that saved nothing is an error, even if the work hid its own failure', async () => {
    await expect(
      db.withUser(her, async (tx) => {
        await tx.query(`insert into learner.lesson_progress (user_id, lesson_slug) values ($1, 'lost')`, [her]);
        await tx.query('select 1 / 0').catch(() => {});
      }),
    ).rejects.toThrow('rolled back');
    expect(await count(her, 'lesson_progress')).toBe(1);
  });
});

describe('cse_app has only the rights it needs', () => {
  test.each([
    ['edit a question', `update public.questions set stem = 'x' where false`],
    ['add a question', `insert into public.questions select * from public.questions where false`],
    ['delete a question', `delete from public.questions where false`],
    ['edit an option', `update public.question_options set is_correct = true where false`],
    ['edit question history', `update public.question_versions set snapshot = '{}' where false`],
    ['run the importer', `select public.import_question('{}')`],
    ['add a member', `insert into learner.members (user_id) values ('x')`],
    ['edit a saved attempt', `update learner.attempts set correct = true where false`],
    ['delete an attempt', `delete from learner.attempts where false`],
    ['edit a bank change', `update learner.mistake_changes set kind = 'hidden' where false`],
    ['delete a bank change', `delete from learner.mistake_changes where false`],
    ['change earned XP', `update learner.xp_events set xp = 1000 where false`],
    ['create a surprise', `insert into learner.surprises (user_id, kind, title) values ('x', 'note', 'x')`],
    ['read sign-in accounts', `select 1 from neon_auth."user"`],
    ['switch off row security', `alter table learner.attempts disable row level security`],
  ])('it cannot %s', async (_name, sql) => {
    await expect(db.withUser(her, (tx) => tx.query(sql))).rejects.toMatchObject({ code: '42501' });
  });

  test('it can read live questions', async () => {
    const rows = await db.withUser(her, async (tx) => (await tx.query('select id from public.questions limit 5')).rowCount);
    expect(rows).toBe(5);
  });
});
