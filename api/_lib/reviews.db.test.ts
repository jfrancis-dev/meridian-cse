// The review schedule, through the real app, against the Neon development branch as cse_app.
// The scenarios run side by side (Vitest runs 5 at once), so each has its own member, app and clock.
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { feedback, quizSession, today, type Feedback, type QuizSession } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';
import { rebuildReviews } from './rebuild.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const members: string[] = [];
const db = createDb(DATABASE_URL!);
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 5 });

interface Question {
  id: string; version: number; stimulus: string | null; kind: string | null; topic: string;
  /** By version number. */
  snapshots: Record<number, { solution: string; options: { correct: boolean; rationale: string }[] }>;
}
let plain: Question[];
let passages: Question[]; // two about one passage
let table: Question;
let chart: Question;
/** Has an older version. */
let changed: Question;

beforeAll(async () => {
  const find = async (where: string, limit: number) =>
    (
      await owner.query<Question>(
        `select q.id, q.version, q.stimulus_id as stimulus, s.kind, q.topic_id as topic,
           (select jsonb_object_agg(v.version, v.snapshot) from public.question_versions v where v.question_id = q.id) as snapshots
         from public.questions q left join public.stimuli s on s.id = q.stimulus_id
         where q.status in ('checked', 'verified') and ${where} order by q.stimulus_id, q.slug limit ${limit}`,
      )
    ).rows;
  const noPictures = 'not exists (select 1 from public.question_options o where o.question_id = q.id and o.visual is not null)';
  [plain, passages, [table], [chart], [changed]] = (await Promise.all([
    find(`q.stimulus_id is null and q.version = 1 and ${noPictures}`, 4),
    find(`s.kind = 'passage' and q.version = 1 and (select count(*) from public.questions o
      where o.stimulus_id = q.stimulus_id and o.status in ('checked', 'verified') and o.version = 1) > 1`, 2),
    find(`s.kind = 'table'`, 1),
    find(`s.kind = 'chart'`, 1),
    find(`q.stimulus_id is null and q.version > 1 and ${noPictures}`, 1),
  ])) as [Question[], Question[], [Question], [Question], [Question]];
});
afterAll(async () => {
  for (const name of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${name} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

const rightOf = (q: Question, version = q.version) => q.snapshots[version]!.options.findIndex((o) => o.correct) + 1;
const wrongOf = (q: Question, version = q.version) => (rightOf(q, version) % 4) + 1;
const copyOf = (q: Question, version = q.version) => ({ ...q.snapshots[version], stimulus_kind: q.kind });
const json = async <T>(response: Response) => {
  expect(response.status).toBe(200);
  return (await response.json()) as T;
};

/** The real database, but `after` runs behind each query with its text. */
const watched = (after: (tx: pg.PoolClient, sql: string) => Promise<void>): Db => ({
  ...db,
  withUser: (userId, fn) =>
    db.withUser(userId, (tx, member) =>
      fn(
        new Proxy(tx, {
          get: (target, key) =>
            key === 'query'
              ? async (sql: string, values: unknown[]) => {
                  const result = await target.query(sql, values);
                  await after(target, sql);
                  return result;
                }
              : Reflect.get(target, key),
        }),
        member,
      ),
    ),
});

/** A new member with her own app and clock. Times are in Manila: `at('2027-01-05')` is 10 in the morning. */
async function newLearner(day: string) {
  const user = `test-${run}-${members.length}`;
  members.push(user);
  await owner.query('insert into learner.members (user_id) values ($1)', [user]);
  let time!: Date;
  const at = (date: string, clock = '10:00:00.000') => (time = new Date(`${date}T${clock}+08:00`));
  at(day);
  const appWith = (database: Db) =>
    createApp({ db: database, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });
  const app = appWith(db);
  const get = (path: string) => app.request(`/api${path}`, { headers: { authorization: user } });
  const post = (path: string, body: object, to = app) =>
    to.request(`/api${path}`, { method: 'POST', headers: { authorization: user }, body: JSON.stringify(body) });

  /** Saves a practice with exactly these questions. */
  const session = async (...items: { id: string; version: number }[]) => {
    const id = randomUUID();
    await owner.query(
      `insert into learner.sessions (id, user_id, kind, items, started_at) values ($1, $2, 'practice', $3, $4)`,
      [id, user, JSON.stringify(items.map((q) => ({ question_id: q.id, version: q.version, order: [2, 4, 1, 3] }))), time],
    );
    return id;
  };
  const answer = async (to: string, q: { id: string }, chosen: number) =>
    json<Feedback>(await post(`/sessions/${to}/answers`, { id: randomUUID(), questionId: q.id, chosen, ms: 9000 }));
  /** Answers one question in a practice of its own. */
  const answers = async (q: Question, right: boolean, version = q.version) =>
    answer(await session({ id: q.id, version }), q, (right ? rightOf : wrongOf)(q, version));
  const review = (change: object = {}) => post('/sessions', { id: randomUUID(), kind: 'review', count: 50, ...change });
  /** Starts her due reviews and answers this question there. */
  const reviews = async (q: Question, right: boolean) => {
    const { id, kind, questions } = await json<QuizSession>(await review());
    expect(kind).toBe('review');
    expect(questions.map((x) => [x.id, x.version])).toContainEqual([q.id, q.version]);
    return answer(id, q, (right ? rightOf : wrongOf)(q));
  };

  const row = async (q: { id: string }) =>
    (await owner.query('select * from learner.mistakes where user_id = $1 and question_id = $2', [user, q.id])).rows[0];
  const changes = async () =>
    (await owner.query('select question_id as id, kind, changed_at as at from learner.mistake_changes where user_id = $1 order by changed_at', [user])).rows;
  const attempts = async () =>
    (await owner.query('select count(*)::int as n from learner.attempts where user_id = $1', [user])).rows[0].n as number;
  const rebuild = (write = false) => db.withUser(user, (tx) => rebuildReviews(tx, user, write));
  /** The saved schedule is this one, and the rebuild agrees. */
  const expectSchedule = async (
    q: { id: string }, state: string, streak: number, due_on: string | null, mastered_version: number | null = null,
  ) => {
    const [saved, rebuilt] = await Promise.all([row(q), rebuild()]);
    expect(saved).toMatchObject({ state, streak, due_on, mastered_version });
    expect(rebuilt).toEqual({ differences: [], missing: 0 });
  };
  const due = async () => today.parse(await json(await get('/today'))).due;

  /** Saves a mistake and the events behind it, as if they had happened. The first event is the first miss. */
  const seed = async (
    q: { id: string; version: number },
    schedule: { state: string; streak: number; due_on: string | null; mastered_version?: number },
    events: ['miss' | 'right' | 'hidden', string][],
  ) => {
    await owner.query(
      `insert into learner.mistakes (user_id, question_id, version, snapshot, chosen, state, streak, due_on, mastered_version)
       values ($1, $2, $3, '{"stem": "Seeded"}', 1, $4, $5, $6, $7)`,
      [user, q.id, q.version, schedule.state, schedule.streak, schedule.due_on, schedule.mastered_version ?? null],
    );
    for (const [what, date] of events) {
      const when = new Date(`${date}T10:00:00+08:00`);
      if (what === 'hidden')
        await owner.query('insert into learner.mistake_changes values ($1, $2, $3, $4)', [user, q.id, what, when]);
      else
        await owner.query(
          `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
           values ($1, $2, $3, $4, $5, 't', 's', 1, $6, 1000, $7)`,
          [randomUUID(), user, await session(q), q.id, q.version, what === 'right', when],
        );
    }
    if (events.length > 0) expect(await rebuild()).toEqual({ differences: [], missing: 0 });
  };

  return {
    user, at, now: () => time, app, appWith, get, post, session, answer, answers, review, reviews, row, changes, attempts,
    rebuild, expectSchedule, due, seed,
  };
}

const fullCycle: ['miss' | 'right', string][] = [
  ['miss', '2027-01-05'], ['right', '2027-01-06'], ['right', '2027-01-09'], ['right', '2027-01-16'], ['right', '2027-01-30'],
];

describe.concurrent('the schedule', () => {
  test('a miss, then right after 1, 3, 7 and 14 days, is mastered', { timeout: 40_000 }, async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-01-05');
    expect((await her.answers(q, true)).review).toBeNull(); // never missed
    expect(await her.row(q)).toBeUndefined();
    her.at('2027-01-05', '11:00:00.000');
    expect((await her.answers(q, false)).review).toEqual({ dueOn: '2027-01-06', streak: 0, mastered: false });
    await her.expectSchedule(q, 'learning', 0, '2027-01-06');

    // One millisecond before the day changes in Manila, nothing is due yet.
    her.at('2027-01-05', '23:59:59.999');
    expect(await her.due()).toBe(0);
    expect((await her.answers(q, true)).review).toEqual({ dueOn: '2027-01-06', streak: 0, mastered: false });
    await her.expectSchedule(q, 'learning', 0, '2027-01-06');
    her.at('2027-01-06', '00:00:00.000');
    expect(await her.due()).toBe(1);

    const steps = [['2027-01-06', '2027-01-09'], ['2027-01-09', '2027-01-16'], ['2027-01-16', '2027-01-30']] as const;
    for (const [index, [day, dueOn]] of steps.entries()) {
      her.at(day, '00:00:00.001');
      expect((await her.reviews(q, true)).review).toEqual({ dueOn, streak: index + 1, mastered: false });
      await her.expectSchedule(q, 'learning', index + 1, dueOn);
    }
    her.at('2027-01-30');
    expect((await her.reviews(q, true)).review).toEqual({ dueOn: null, streak: 4, mastered: true });
    await her.expectSchedule(q, 'mastered', 4, null, q.version);
    her.at('2027-02-20');
    expect((await her.answers(q, true)).review).toEqual({ dueOn: null, streak: 4, mastered: true });
    expect(await her.due()).toBe(0);
    her.at('2027-02-21');
    await her.answers(q, false);
    await her.expectSchedule(q, 'learning', 0, '2027-02-22');
  });

  test('a late review, a second miss, and the limit of March 12', { timeout: 40_000 }, async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-02-18');
    await her.answers(q, false);
    her.at('2027-02-24'); // 5 days late
    await her.reviews(q, true);
    await her.expectSchedule(q, 'learning', 1, '2027-02-27');
    her.at('2027-02-27');
    expect((await her.reviews(q, false)).review).toEqual({ dueOn: '2027-02-28', streak: 0, mastered: false });
    await her.expectSchedule(q, 'learning', 0, '2027-02-28');
    for (const [day, streak, dueOn] of [['2027-02-28', 1, '2027-03-03'], ['2027-03-03', 2, '2027-03-10'], ['2027-03-10', 3, '2027-03-12']] as const) {
      her.at(day);
      await her.reviews(q, true);
      await her.expectSchedule(q, 'learning', streak, dueOn);
    }
    her.at('2027-03-12');
    expect((await her.reviews(q, true)).review).toEqual({ dueOn: null, streak: 4, mastered: true });
    await her.expectSchedule(q, 'mastered', 4, null, q.version);
  });

  test('on March 12 a review counts and a miss is saved, but nothing gets a new date', async () => {
    const q = plain[1]!;
    const her = await newLearner('2027-03-11');
    await her.answers(q, false);
    await her.expectSchedule(q, 'learning', 0, '2027-03-12');
    her.at('2027-03-12');
    expect((await her.reviews(q, true)).review).toEqual({ dueOn: null, streak: 1, mastered: false });
    await her.expectSchedule(q, 'learning', 1, null);
    her.at('2027-03-12', '11:00:00.000');
    await her.answers(q, false);
    await her.expectSchedule(q, 'learning', 0, null);
    expect((await her.row(q)).times_missed).toBe(2);
  });

  test('two open sessions with the same question: a right and a wrong answer at once, then two wrong ones', async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    her.at('2027-01-06');
    const sessions = [await her.session(q), await her.session(q), await her.session(q), await her.session(q)] as const;
    await Promise.all([her.answer(sessions[0], q, rightOf(q)), her.answer(sessions[1], q, wrongOf(q))]);
    await her.expectSchedule(q, 'learning', 0, '2027-01-07');
    expect((await her.row(q)).times_missed).toBe(2);
    her.at('2027-01-07');
    await Promise.all([her.answer(sessions[2], q, wrongOf(q)), her.answer(sessions[3], q, wrongOf(q))]);
    await her.expectSchedule(q, 'learning', 0, '2027-01-08');
    expect((await her.row(q)).times_missed).toBe(4);
  });

  test('a miss that arrives in the middle of a right answer waits for it, and wins', async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    her.at('2027-01-06');
    const [right, wrong] = [await her.session(q), await her.session(q)];
    let miss: Promise<Feedback> | undefined;
    const slow = her.appWith(
      watched(async (_tx, sql) => {
        if (!sql.includes('as "liveVersion"')) return;
        miss = her.answer(wrong, q, wrongOf(q));
        // Without the lock, the miss is saved now, and the right answer then writes over it.
        await Promise.race([miss, new Promise((resolve) => setTimeout(resolve, 2_500))]);
      }),
    );
    const body = { id: randomUUID(), questionId: q.id, chosen: rightOf(q), ms: 1000 };
    expect((await her.post(`/sessions/${right}/answers`, body, slow)).status).toBe(200);
    expect((await miss!).review).toEqual({ dueOn: '2027-01-07', streak: 0, mastered: false });
    await her.expectSchedule(q, 'learning', 0, '2027-01-07');
    expect((await her.row(q)).times_missed).toBe(2);
  });

  test.each(['in a row', 'at once'])('an answer sent 5 times %s counts once, with equal replies', async (how) => {
    const [q, first] = plain as [Question, Question];
    const her = await newLearner('2027-01-05');
    const fiveTimes = async (to: Question, chosen: number) => {
      const path = `/sessions/${await her.session(to)}/answers`;
      const body = { id: randomUUID(), questionId: to.id, chosen, ms: 1000 };
      const replies: Response[] = [];
      if (how === 'at once') replies.push(...(await Promise.all([1, 2, 3, 4, 5].map(() => her.post(path, body)))));
      else for (let i = 0; i < 5; i++) replies.push(await her.post(path, body));
      expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
      expect(new Set(await Promise.all(replies.map((r) => r.text()))).size).toBe(1);
    };
    await fiveTimes(first, wrongOf(first)); // a first miss, with no mistake to lock yet
    expect((await her.row(first)).times_missed).toBe(1);
    await fiveTimes(q, wrongOf(q));
    her.at('2027-01-06');
    await fiveTimes(q, rightOf(q));
    await her.expectSchedule(q, 'learning', 1, '2027-01-09');
    expect((await her.row(q)).times_missed).toBe(1);
    expect(await her.attempts()).toBe(3);
  });

  test('a crash right after the mistake is written saves neither the answer nor the mistake', async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-01-05');
    let crashes = 0;
    const dying = her.appWith(
      watched(async (tx, sql) => {
        if (!sql.includes('insert into learner.mistakes')) return;
        crashes++;
        expect((await tx.query('select 1 from learner.mistakes')).rowCount).toBe(1);
        await tx.query('select pg_terminate_backend(pg_backend_pid())').catch(() => {});
      }),
    );
    const path = `/sessions/${await her.session(q)}/answers`;
    const body = { id: randomUUID(), questionId: q.id, chosen: wrongOf(q), ms: 1000 };
    expect((await her.post(path, body, dying)).status).toBe(503);
    expect(crashes).toBe(1);
    expect(await her.attempts()).toBe(0);
    expect(await her.row(q)).toBeUndefined();
    expect((await her.post(path, body)).status).toBe(200);
    expect(await her.attempts()).toBe(1);
    await her.expectSchedule(q, 'learning', 0, '2027-01-06');
  });
});

describe.concurrent('the saved copy', () => {
  test.each(['plain', 'passage', 'table'])('of a %s question is complete, and a second miss keeps her words', async (kind) => {
    const q = kind === 'plain' ? plain[0]! : kind === 'passage' ? passages[0]! : table;
    expect(q.kind).toBe(kind === 'plain' ? null : kind);
    const her = await newLearner('2027-01-05');
    await her.answers(q, false);
    const firstMiss = her.now();
    const first = await her.row(q);
    expect(first).toMatchObject({
      version: q.version, chosen: wrongOf(q), times_missed: 1, reason: null, note: null,
      first_missed_at: firstMiss, last_missed_at: firstMiss,
    });
    expect(first.snapshot).toEqual(copyOf(q));
    if (kind !== 'plain') expect(first.snapshot.stimulus_data).toBeTruthy();

    await owner.query(
      `update learner.mistakes set reason = 'careless', note = 'Read it twice' where user_id = $1 and question_id = $2`,
      [her.user, q.id],
    );
    her.at('2027-01-08');
    const other = (wrongOf(q) % 4) + 1 === rightOf(q) ? (rightOf(q) % 4) + 1 : (wrongOf(q) % 4) + 1;
    await her.answer(await her.session(q), q, other);
    expect(await her.row(q)).toEqual({
      ...first, chosen: other, times_missed: 2, due_on: '2027-01-09', last_missed_at: her.now(),
      reason: 'careless', note: 'Read it twice',
    });
  });

  test('moves to a newer version with her next right answer, never back, and the streak goes on', async () => {
    const q = changed;
    const old = q.version - 1;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false, old);
    expect(await her.row(q)).toMatchObject({ version: old, chosen: wrongOf(q, old), snapshot: copyOf(q, old) });
    // Not due yet, but the text is replaced.
    her.at('2027-01-05', '12:00:00.000');
    await her.answers(q, true);
    await her.expectSchedule(q, 'learning', 0, '2027-01-06');
    const now = { version: q.version, chosen: rightOf(q), snapshot: copyOf(q), times_missed: 1 };
    expect(await her.row(q)).toMatchObject(now);
    // A due review of the old version, from a session that was still open.
    her.at('2027-01-06');
    await her.answers(q, true, old);
    await her.expectSchedule(q, 'learning', 1, '2027-01-09');
    expect(await her.row(q)).toMatchObject(now);
  });

  test('moves to a newer version in a due review too', async () => {
    const q = changed;
    const her = await newLearner('2027-01-05');
    await her.answers(q, false, q.version - 1);
    her.at('2027-01-06');
    await her.reviews(q, true);
    await her.expectSchedule(q, 'learning', 1, '2027-01-09');
    expect(await her.row(q)).toMatchObject({ version: q.version, chosen: rightOf(q), snapshot: copyOf(q) });
  });
});

describe.concurrent('a change in the bank', () => {
  test('a hidden question is retired once, keeps its copy, and leaves the due count', async () => {
    const her = await newLearner('2027-01-20');
    const hidden = { id: randomUUID(), version: 1 };
    await her.seed(plain[0]!, { state: 'learning', streak: 0, due_on: '2027-01-06' }, [['miss', '2027-01-05']]);
    await her.seed(hidden, { state: 'learning', streak: 1, due_on: '2027-01-09' }, [['miss', '2027-01-05'], ['right', '2027-01-06']]);
    const before = await her.row(hidden);
    expect(await her.due()).toBe(1);
    const found = her.now();
    expect(await her.row(hidden)).toEqual({ ...before, state: 'retired', due_on: null });
    await her.expectSchedule(hidden, 'retired', 1, null);
    her.at('2027-01-21');
    expect(await her.due()).toBe(1);
    expect((await her.review()).status).toBe(200);
    expect(await her.changes()).toEqual([{ id: hidden.id, kind: 'hidden', at: found }]);
  });

  test('a mastered question that is hidden stays mastered', async () => {
    const her = await newLearner('2027-02-10');
    const hidden = { id: randomUUID(), version: 1 };
    await her.seed(hidden, { state: 'mastered', streak: 4, due_on: null, mastered_version: 1 }, fullCycle);
    expect(await her.due()).toBe(0);
    await her.expectSchedule(hidden, 'mastered', 4, null, 1);
    expect(await her.changes()).toEqual([]);
  });

  test('a question that is live again is due today, with the same streak', async () => {
    const q = plain[0]!;
    const her = await newLearner('2027-02-10');
    await her.seed(q, { state: 'retired', streak: 2, due_on: null }, [...fullCycle.slice(0, 3), ['hidden', '2027-01-12']]);
    // Two reads at once find the same change, and save it once.
    expect(await Promise.all([her.due(), her.due()])).toEqual([1, 1]);
    const found = her.now();
    await her.expectSchedule(q, 'learning', 2, '2027-02-10');
    her.at('2027-02-11');
    expect(await her.due()).toBe(1);
    expect((await her.changes()).slice(1)).toEqual([{ id: q.id, kind: 'restored', at: found }]);
    await her.reviews(q, true);
    await her.expectSchedule(q, 'learning', 3, '2027-02-25');
  });

  test('a mastered question with a new version gets one check review', async () => {
    const q = changed;
    const old = { id: q.id, version: 1 };
    const her = await newLearner('2027-02-10');
    await her.seed(old, { state: 'mastered', streak: 4, due_on: null, mastered_version: 1 }, fullCycle);
    expect(await her.due()).toBe(1);
    const found = her.now();
    await her.expectSchedule(q, 'learning', 3, '2027-02-10', 1);
    her.at('2027-02-11');
    expect(await her.due()).toBe(1);
    expect(await her.changes()).toEqual([{ id: q.id, kind: 'corrected', at: found }]);
    await her.reviews(q, true);
    await her.expectSchedule(q, 'mastered', 4, null, q.version);
    expect(await her.row(q)).toMatchObject({ version: q.version, snapshot: copyOf(q) });
    her.at('2027-02-12');
    expect(await her.due()).toBe(0);
    expect(await her.changes()).toHaveLength(1);
  });

  test('an answer finds the change first, if nothing read it before', async () => {
    const q = changed;
    const her = await newLearner('2027-02-10');
    await her.seed({ id: q.id, version: 1 }, { state: 'mastered', streak: 4, due_on: null, mastered_version: 1 }, fullCycle);
    // An old session still holds version 1, so she masters that one again.
    expect((await her.answers(q, true, 1)).review).toEqual({ dueOn: null, streak: 4, mastered: true });
    await her.expectSchedule(q, 'mastered', 4, null, 1);
    expect(await her.changes()).toEqual([{ id: q.id, kind: 'corrected', at: her.now() }]);
    // The next read asks for the check review of the live version. She fails it.
    her.at('2027-02-11');
    await her.reviews(q, false);
    await her.expectSchedule(q, 'learning', 0, '2027-02-12', 1);
    expect(await her.changes()).toHaveLength(2);
  });
});

describe.concurrent('due reviews', () => {
  test('hold only her due questions, the longest due first, and reveal no answer', async () => {
    const her = await newLearner('2027-02-10');
    const other = await newLearner('2027-02-10');
    expect((await her.review()).status).toBe(404);
    const learning = (due_on: string) => ({ state: 'learning', streak: 0, due_on });
    await her.seed(plain[0]!, learning('2027-02-10'), []);
    await her.seed(plain[1]!, learning('2027-02-01'), []);
    await her.seed(plain[2]!, learning('2027-02-11'), []); // tomorrow
    await her.seed(passages[0]!, learning('2027-02-03'), []);
    await her.seed(passages[1]!, learning('2027-02-09'), []);
    await her.seed({ id: changed.id, version: 1 }, learning('2027-02-05'), []);
    await her.seed(table, { state: 'mastered', streak: 4, due_on: null, mastered_version: table.version }, []);
    await her.seed(chart, learning('2027-01-01'), []); // the app can't show it yet
    await other.seed(plain[3]!, learning('2027-02-01'), []);

    const { rows } = await owner.query(
      `select count(*)::int as n from learner.mistakes where user_id = $1 and state = 'learning'
         and due_on between '2000-01-01' and '2027-02-10' and question_id <> $2`,
      [her.user, chart.id],
    );
    expect(rows).toEqual([{ n: 5 }]);
    expect(await her.due()).toBe(5);
    expect(await other.due()).toBe(1);

    const response = await her.review();
    const text = await response.text();
    const session = quizSession.parse(JSON.parse(text));
    expect(session).toMatchObject({ kind: 'review', finishedAt: null, feedback: {} });
    const order = [plain[1]!, passages[0]!, passages[1]!, changed, plain[0]!];
    const place = (id: string) => order.findIndex((q) => q.id === id);
    const places = session.questions.map((q) => place(q.id));
    expect([places[0], ...places.slice(1, 3).sort(), ...places.slice(3)]).toEqual([0, 1, 2, 3, 4]);
    expect(session.questions.map((q) => q.version)).toEqual(places.map((p) => order[p]!.version));
    const secrets = order.flatMap((q) => {
      const { solution, options } = q.snapshots[q.version]!;
      return [solution, ...options.map((o) => o.rationale)];
    });
    expect(secrets.filter((secret) => text.includes(JSON.stringify(secret).slice(1, -1)))).toEqual([]);
    expect(text).not.toMatch(/Seeded|"(correct|rationale|solution|answer)"/);

    const only = async (change: object) => (await json<QuizSession>(await her.review(change))).questions.map((q) => q.id);
    expect(await only({ count: 1 })).toEqual([plain[1]!.id]);
    const topic = passages[0]!.topic;
    expect((await only({ topic })).sort()).toEqual(order.filter((q) => q.topic === topic).map((q) => q.id).sort());
    expect((await her.review({ skill: 'nothing' })).status).toBe(404);
    expect((await her.row(chart)).state).toBe('learning');
    // She answers one and leaves: the others are still due.
    const first = order.find((q) => q.id === session.questions[0]!.id)!;
    await her.answer(session.id, first, rightOf(first as Question));
    expect(await her.due()).toBe(4);
    // A review is not a practice to continue.
    expect(today.parse(await json(await her.get('/today'))).open).toBeNull();
  });

  test('are only for members, and the session shows where each answered question stands now', async () => {
    const [q, never] = plain as [Question, Question];
    const her = await newLearner('2027-01-05');
    const session = await her.session(q, never);
    const replies = {
      [q.id]: await her.answer(session, q, wrongOf(q)),
      [never.id]: await her.answer(session, never, rightOf(never)),
    };
    const saved = async () => (await json<QuizSession>(await her.get(`/sessions/${session}`))).feedback;
    expect(await saved()).toEqual(replies);
    expect(feedback.parse(replies[never.id]).review).toBeNull();
    her.at('2027-01-06');
    const { review } = await her.reviews(q, true);
    expect(review).toEqual({ dueOn: '2027-01-09', streak: 1, mastered: false });
    expect((await saved())[q.id]).toEqual({ ...replies[q.id], review });

    const stranger = { method: 'POST', headers: { authorization: `test-${run}-stranger` } };
    const body = JSON.stringify({ id: randomUUID(), kind: 'review', count: 10 });
    expect((await her.app.request('/api/sessions', { ...stranger, body })).status).toBe(403);
  });
});

test.concurrent('the rebuild reports a wrong schedule, and corrects that and nothing else', { timeout: 30_000 }, async () => {
  const [q, fine, lost] = plain as [Question, Question, Question];
  const her = await newLearner('2027-01-05');
  await her.answers(q, false);
  await her.answers(fine, false);
  await owner.query(`update learner.mistakes set reason = 'rushed', note = 'Slow down' where user_id = $1`, [her.user]);
  her.at('2027-01-06');
  await her.answers(q, true);
  const good = [await her.row(q), await her.row(fine)];

  await owner.query(
    `update learner.mistakes set state = 'mastered', streak = 4, due_on = null, mastered_version = 7
     where user_id = $1 and question_id = $2`,
    [her.user, q.id],
  );
  const wrong = await her.row(q);
  const difference = {
    questionId: q.id,
    saved: { state: 'mastered', streak: 4, dueOn: null, masteredVersion: 7 },
    rebuilt: { state: 'learning', streak: 1, dueOn: '2027-01-09', masteredVersion: null },
  };
  expect(await her.rebuild()).toEqual({ differences: [difference], missing: 0 });
  expect(await her.row(q)).toEqual(wrong);

  const command = (...options: string[]) =>
    new Promise<{ code: number; output: string }>((resolve) => {
      const file = ['--env-file=.env.development.local', '--import', 'tsx', 'api/_lib/rebuild-cli.ts', her.user, ...options];
      execFile(process.execPath, file, (error, stdout, stderr) =>
        resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
      );
    });
  const report = await command();
  expect(report.code).toBe(1);
  expect(report.output).toContain(q.id);
  expect(report.output).not.toContain(fine.id);
  expect(report.output).not.toMatch(new RegExp(`${her.user}|postgres|neon`));
  expect(await her.row(q)).toEqual(wrong);
  expect(await command('--write')).toMatchObject({ code: 0 });
  expect([await her.row(q), await her.row(fine)]).toEqual(good);

  // A miss without a mistake is counted and left alone. A mistake that no answer explains can't be corrected.
  await owner.query('delete from learner.mistakes where user_id = $1 and question_id = $2', [her.user, fine.id]);
  await her.seed(lost, { state: 'learning', streak: 0, due_on: '2027-01-06' }, []);
  const unexplained = await her.row(lost);
  expect(await her.rebuild(true)).toMatchObject({ differences: [{ questionId: lost.id, rebuilt: null }], missing: 1 });
  expect(await her.row(lost)).toEqual(unexplained);
  expect(await her.row(fine)).toBeUndefined();
});
