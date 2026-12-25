// What answers and reasons pay, through the real app, against the Neon development branch as cse_app.
// The scenarios run side by side (Vitest runs 5 at once), so each has its own member, app and clock.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { feedback, type Feedback, type QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';
import { checkXp, rebuildReviews } from './rebuild.js';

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
  /** By version number. */
  snapshots: Record<number, { difficulty: number; options: { correct: boolean }[] }>;
}
/** Pay 10 and 15 for a right answer. */
let easy: Question;
let hard: Question;
/** Has an older version. */
let changed: Question;

beforeAll(async () => {
  const find = async (where: string) =>
    (
      await owner.query<Question>(
        `select q.id, q.version,
           (select jsonb_object_agg(v.version, v.snapshot) from public.question_versions v where v.question_id = q.id) as snapshots
         from public.questions q where q.status in ('checked', 'verified') and q.stimulus_id is null and ${where}
           and not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)
         order by q.slug limit 1`,
      )
    ).rows[0]!;
  [easy, hard, changed] = await Promise.all([
    find('q.version = 1 and q.difficulty = 3'), find('q.version = 1 and q.difficulty = 4'), find('q.version > 1'),
  ]);
});
afterAll(async () => {
  for (const name of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${name} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

const rightOf = (q: Question, version = q.version) => q.snapshots[version]!.options.findIndex((o) => o.correct) + 1;
const wrongOf = (q: Question, version = q.version) => (rightOf(q, version) % 4) + 1;
const pays = (q: Question, version = q.version) => (q.snapshots[version]!.difficulty >= 4 ? 15 : 10);
const json = async <T>(response: Response) => {
  expect(response.status).toBe(200);
  return (await response.json()) as T;
};

/** The real database, but `after` runs behind each query with its text. */
const watched = (after: (tx: pg.PoolClient, sql: string) => Promise<void>): Db => ({
  ...db,
  withUser: (userId, fn) =>
    db.withUser(userId, (tx, member) => {
      const query = async (sql: string, values: unknown[]) => {
        const result = await tx.query(sql, values);
        await after(tx, sql);
        return result;
      };
      return fn(new Proxy(tx, { get: (target, key) => (key === 'query' ? query : Reflect.get(target, key)) }), member);
    }),
});

/** A new member with her own app and clock. Times are in Manila, at 10 in the morning. */
async function newLearner(day: string) {
  const user = `test-${run}-earn-${members.length}`;
  members.push(user);
  await owner.query('insert into learner.members (user_id) values ($1)', [user]);
  let time!: Date;
  const at = (date: string, clock = '10:00:00') => (time = new Date(`${date}T${clock}+08:00`));
  at(day);
  const appWith = (database: Db) =>
    createApp({ db: database, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });
  const app = appWith(db);
  const send = (path: string, method = 'GET', body?: object, to = app) =>
    to.request(`/api${path}`, { method, headers: { authorization: user }, body: body && JSON.stringify(body) });

  /** Saves a practice with only this question. */
  const session = async (q: { id: string }, version: number) => {
    const id = randomUUID();
    await owner.query(
      `insert into learner.sessions (id, user_id, kind, items, started_at) values ($1, $2, 'practice', $3, $4)`,
      [id, user, JSON.stringify([{ question_id: q.id, version, order: [2, 4, 1, 3] }]), time],
    );
    return id;
  };
  /** Every reply so far, by session. */
  const replies = new Map<string, Feedback>();
  /** Answers one question in a practice of its own. Returns what it paid and what it did to the card. */
  const answers = async (q: Question, right: boolean, version = q.version) => {
    const to = await session(q, version);
    const body = { id: randomUUID(), questionId: q.id, chosen: (right ? rightOf : wrongOf)(q, version), ms: 9000 };
    const reply = await json<Feedback>(await send(`/sessions/${to}/answers`, 'POST', body));
    expect(feedback.parse(reply)).toEqual(reply);
    replies.set(to, reply);
    return [reply.xp, reply.card];
  };
  const change = async (q: Question, body: object, to = app) =>
    json(await send(`/mistakes/${q.id}`, 'PATCH', body, to));
  /** Her XP rows as "kind ref xp", without the question id. */
  const rows = async (q?: { id: string }) => {
    const found = await owner.query<{ kind: string; ref: string; xp: number }>(
      `select kind, ref, xp from learner.xp_events where user_id = $1 and ref like $2 order by earned_at, xp, ref`,
      [user, `${q?.id ?? ''}%`],
    );
    return found.rows.map(({ kind, ref, xp }) => `${kind} ${q ? ref.replace(q.id, 'q') : ref} ${xp}`);
  };
  const total = async () => (await json<{ xp: number }>(await send('/me'))).xp;
  const mistake = async (q: { id: string }) =>
    (await owner.query('select * from learner.mistakes where user_id = $1 and question_id = $2', [user, q.id])).rows[0];
  const attempts = async () =>
    (await owner.query('select count(*)::int as n from learner.attempts where user_id = $1', [user])).rows[0].n as number;
  const check = () => db.withUser(user, (tx) => checkXp(tx, user));
  /** The rebuild command would find nothing at all. */
  const expectNoDifferences = async () => {
    expect(await check()).toEqual([]);
    expect(await db.withUser(user, (tx) => rebuildReviews(tx, user, false))).toEqual({ differences: [], missing: 0 });
  };
  return {
    user, at, now: () => time, appWith, send, session, replies, answers, change, rows, total, mistake, attempts, check, expectNoDifferences,
  };
}

const cycle = ['2027-01-06', '2027-01-09', '2027-01-16', '2027-01-30'];

describe.concurrent('XP', () => {
  test('a full cycle pays each thing once, and the total is the sum of all replies', { timeout: 60_000 }, async () => {
    const q = hard;
    const [her, other] = [await newLearner('2027-01-05'), await newLearner('2027-01-05')];
    expect(await other.answers(q, true)).toEqual([15, null]);
    expect(await her.answers(q, false)).toEqual([0, null]);
    await her.change(q, { reason: 'rushed' });
    const [first, ...later] = cycle as [string, ...string[]];
    her.at(first);
    expect(await her.answers(q, true)).toEqual([35, 'cracked']); // the first right answer, on a due review
    for (const [index, day] of later.entries()) {
      her.at(day);
      expect(await her.answers(q, true)).toEqual(index < 2 ? [20, 'cracked'] : [70, 'mastered']);
    }
    const once = [
      'reason q 5', 'correct q 15', 'review q:2027-01-06 20', 'review q:2027-01-09 20', 'review q:2027-01-16 20',
      'review q:2027-01-30 20', `mastered q:${q.version} 50`,
    ];
    expect(await her.rows(q)).toEqual(once);
    const sum = [...her.replies.values()].reduce((all, reply) => all + reply.xp, 0);
    expect(await her.total()).toBe(sum + 5);
    expect(sum).toBe(145);
    await her.expectNoDifferences();

    // The same version again, after a second miss: a gold card, but no second 50, 15 or 5.
    her.at('2027-02-01');
    expect(await her.answers(q, true)).toEqual([0, null]);
    expect(await her.answers(q, false)).toEqual([0, null]);
    await her.change(q, { reason: 'careless' });
    for (const [index, day] of ['2027-02-02', '2027-02-05', '2027-02-12', '2027-02-26'].entries()) {
      her.at(day);
      expect(await her.answers(q, true)).toEqual([20, index < 3 ? 'cracked' : 'mastered']);
    }
    expect(await her.rows(q)).toEqual([
      ...once, ...['02-02', '02-05', '02-12', '02-26'].map((day) => `review q:2027-${day} 20`),
    ]);
    expect(await her.total()).toBe(230);
    await her.expectNoDifferences();

    // A session that is opened again shows the same XP and card for each answer.
    await Promise.all(
      [...her.replies].map(async ([id, reply]) => {
        const { xp, card } = (await json<QuizSession>(await her.send(`/sessions/${id}`))).feedback[q.id]!;
        expect({ xp, card }).toEqual({ xp: reply.xp, card: reply.card });
      }),
    );
    expect(await other.rows(q)).toEqual(['correct q 15']);
    expect(await other.total()).toBe(15);
  });

  test.each(['in a row', 'at once'])('the same answer sent 5 times %s pays once, with equal replies', { timeout: 30_000 }, async (how) => {
    const q = hard;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    her.at('2027-01-06');
    const path = `/sessions/${await her.session(q, q.version)}/answers`;
    const body = { id: randomUUID(), questionId: q.id, chosen: rightOf(q), ms: 1000 };
    const fiveTimes = async (send: () => Promise<Response> | Response) => {
      const replies: Response[] = [];
      if (how === 'at once') replies.push(...(await Promise.all([1, 2, 3, 4, 5].map(send))));
      else for (let i = 0; i < 5; i++) replies.push(await send());
      const texts = await Promise.all(replies.map((r) => r.text()));
      expect(new Set(texts).size).toBe(1);
      return JSON.parse(texts[0]!) as Feedback;
    };
    expect(await fiveTimes(() => her.send(path, 'POST', body))).toMatchObject({ xp: 35, card: 'cracked' });
    // The id in capitals is the same question.
    const loud = { ...body, id: randomUUID(), questionId: q.id.toUpperCase() };
    expect(await json(await her.send(path, 'POST', loud))).toMatchObject({ xp: 35, card: 'cracked' });
    await fiveTimes(() => her.send(`/mistakes/${q.id.toUpperCase()}`, 'PATCH', { reason: 'guessed' }));
    await her.change(q, { reason: 'concept' });
    expect((await her.rows(q)).sort()).toEqual(['correct q 15', 'reason q 5', 'review q:2027-01-06 20']);
    expect(await her.total()).toBe(40);
  });

  test('two sessions that answer one question right at once are both saved, and paid once', async () => {
    const q = easy;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    her.at('2027-01-06');
    await Promise.all([her.answers(q, true), her.answers(q, true)]);
    expect(await her.attempts()).toBe(3);
    expect(await her.rows(q)).toEqual(['correct q 10', 'review q:2027-01-06 20']);
    await her.expectNoDifferences();
  });

  test('a crash after the first XP row saves nothing, and the same answer is paid later', { timeout: 30_000 }, async () => {
    const q = easy;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    const before = await her.mistake(q);
    her.at('2027-01-06');
    let crashes = 0;
    const dying = her.appWith(
      watched(async (tx, sql) => {
        if (!sql.includes('insert into learner.xp_events')) return;
        crashes++;
        expect((await tx.query('select 1 from learner.xp_events')).rowCount).toBe(1);
        await tx.query('select pg_terminate_backend(pg_backend_pid())').catch(() => {});
      }),
    );
    const path = `/sessions/${await her.session(q, q.version)}/answers`;
    const body = { id: randomUUID(), questionId: q.id, chosen: rightOf(q), ms: 1000 };
    expect((await her.send(path, 'POST', body, dying)).status).toBe(503);
    expect((await her.send(`/mistakes/${q.id}`, 'PATCH', { reason: 'rushed' }, dying)).status).toBe(503);
    expect(crashes).toBe(2);
    expect(await her.rows()).toEqual([]);
    expect(await her.attempts()).toBe(1);
    expect(await her.mistake(q)).toEqual(before);
    expect(await json(await her.send(path, 'POST', body))).toMatchObject({ xp: 30, card: 'cracked' });
  });

  test('a wrong answer, a note alone, and an early right answer that was paid before earn nothing', async () => {
    const q = easy;
    const her = await newLearner('2027-01-05');
    expect(await her.answers(q, true)).toEqual([10, null]);
    her.at('2027-01-05', '11:00:00');
    expect(await her.answers(q, false)).toEqual([0, null]);
    await her.change(q, { note: 'Read the last line first.' });
    her.at('2027-01-05', '12:00:00');
    expect(await her.answers(q, true)).toEqual([0, null]);
    expect((await her.send(`/mistakes/${hard.id}`, 'PATCH', { reason: 'rushed' })).status).toBe(404);
    expect(await her.rows()).toEqual([`correct ${q.id} 10`]);
    await her.expectNoDifferences();
  });
});

describe.concurrent('after a change in the bank', () => {
  test('mastering the corrected version pays once more', { timeout: 40_000 }, async () => {
    const q = changed;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false, 1);
    for (const day of cycle) {
      her.at(day);
      await her.answers(q, true, 1);
    }
    her.at('2027-02-01');
    expect(await json(await her.send('/today'))).toMatchObject({ due: 1 }); // the check review
    await her.expectNoDifferences();
    expect(await her.answers(q, true)).toEqual([70, 'mastered']);
    expect((await her.rows(q)).slice(-3)).toEqual(['mastered q:1 50', 'review q:2027-02-01 20', `mastered q:${q.version} 50`]);
    expect((await her.rows(q))[0]).toBe(`correct q ${pays(q, 1)}`);
    await her.expectNoDifferences();
  });

  test('mastering the corrected version on the day of the last review is a gold moment too', { timeout: 40_000 }, async () => {
    const q = changed;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false, 1);
    for (const day of cycle) {
      her.at(day);
      await her.answers(q, true, 1);
    }
    her.at(cycle.at(-1)!, '11:00:00');
    expect(await json(await her.send('/today'))).toMatchObject({ due: 1 }); // the check review
    // This review was paid an hour ago, so only the mastery pays.
    expect(await her.answers(q, true)).toEqual([50, 'mastered']);
    await her.expectNoDifferences();
  });

  test('a question that comes back twice in one day pays one review', async () => {
    const q = easy;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    /** As if the bank hid it, and a read of the app found that. */
    const hide = async () => {
      await owner.query(`update learner.mistakes set state = 'retired', due_on = null where user_id = $1`, [her.user]);
      await owner.query(`insert into learner.mistake_changes values ($1, $2, 'hidden', $3)`, [her.user, q.id, her.now()]);
      await her.expectNoDifferences();
    };
    her.at('2027-01-05', '11:00:00');
    await hide();
    her.at('2027-01-10');
    expect(await her.answers(q, true)).toEqual([30, 'cracked']);
    her.at('2027-01-10', '11:00:00');
    await hide();
    her.at('2027-01-10', '12:00:00');
    expect(await her.answers(q, true)).toEqual([0, null]);
    expect(await her.mistake(q)).toMatchObject({ state: 'learning', streak: 2 });
    expect(await her.rows(q)).toEqual(['correct q 10', 'review q:2027-01-10 20']);
    await her.expectNoDifferences();
  });
});

test.concurrent('the check finds a missing row, an extra row and a wrong amount, and changes none', { timeout: 40_000 }, async () => {
  const her = await newLearner('2027-01-05');
  await her.answers(easy, true);
  await her.answers(hard, true);
  await her.expectNoDifferences();

  // Hidden questions have no known difficulty, so both amounts are right.
  const [ten, fifteen, unpaid] = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of [ten, fifteen, unpaid])
    await owner.query(
      `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
       values ($1, $2, $3, $4, 1, 't', 's', 1, true, 1000, $5)`,
      [randomUUID(), her.user, await her.session({ id }, 1), id, her.now()],
    );
  const pay = (kind: string, ref: string, xp: number) =>
    owner.query('insert into learner.xp_events (user_id, kind, ref, xp, earned_at) values ($1, $2, $3, $4, $5)', [
      her.user, kind, ref, xp, her.now(),
    ]);
  await pay('correct', ten, 10);
  await pay('correct', fifteen, 15);
  await pay('boss', 'logic', 75); // not about an answer
  await owner.query(`delete from learner.xp_events where user_id = $1 and ref = $2`, [her.user, easy.id]);
  await owner.query(`update learner.xp_events set xp = 10 where user_id = $1 and ref = $2`, [her.user, hard.id]);
  const extra = `${easy.id}:2027-01-05`;
  await pay('review', extra, 20);

  const found = await her.check();
  expect(found).toHaveLength(4);
  expect(found).toEqual(
    expect.arrayContaining([
      { kind: 'correct', ref: easy.id, saved: null, expected: 10 },
      { kind: 'correct', ref: unpaid, saved: null, expected: 10 },
      { kind: 'correct', ref: hard.id, saved: 10, expected: 15 },
      { kind: 'review', ref: extra, saved: 20, expected: null },
    ]),
  );

  const saved = await her.rows();
  for (const options of [[], ['--write']]) {
    const report = await new Promise<{ code: number; output: string }>((resolve) => {
      const file = ['--env-file=.env.development.local', '--import', 'tsx', 'api/_lib/rebuild-cli.ts', her.user, ...options];
      execFile(process.execPath, file, (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
      );
    });
    expect(report.code).toBe(1);
    for (const line of [
      `missing: correct ${easy.id}, 10 XP`, `missing: correct ${unpaid}, 10 XP`,
      `wrong amount: correct ${hard.id}, 10 XP and not 15`, `unexpected: review ${extra}, 20 XP`, '4 differences in XP.',
    ])
      expect(report.output).toContain(line);
    expect(report.output).not.toMatch(new RegExp(`${her.user}|postgres|neon`));
    expect(await her.rows()).toEqual(saved);
  }

  // Like an answer from before there was XP: the next right answer is paid.
  her.at('2027-01-06');
  expect(await her.answers(easy, true)).toEqual([10, null]);
});
