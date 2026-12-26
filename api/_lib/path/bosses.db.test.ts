// The topic bosses and the Path, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Me } from '../../../shared/api.js';
import type { PathReply } from '../../../shared/path.js';
import { quizSession, sessionResult, type QuizSession, type SessionResult } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';
import { finishSession } from '../answers.js';
import { startSession } from '../sessions.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [opener, other, winner, loser, reader] = ['opener', 'other', 'winner', 'loser', 'reader'].map((name) => `test-${run}-boss-${name}`) as
  [string, string, string, string, string];
const members = [opener, other, winner, loser, reader];

let db: Db;
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 3 });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
});
afterAll(async () => {
  for (const table of ['xp_events', 'lesson_progress', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** The app as this member uses it, with a clock of its own. */
function appFor(user: string, start: string, database = db) {
  let now = new Date(start);
  const app = createApp({ db: database, verifyToken: async () => user, signIn: new Hono(), clock: () => now, log: () => {} });
  const ask = (path: string, body?: object) => app.request(`/api${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body) });
  const read = async <T>(path: string, body?: object) => {
    const response = await ask(path, body);
    expect(response.status, path).toBe(200);
    return (await response.json()) as T;
  };
  return {
    ask,
    read,
    setTime: (time: string) => (now = new Date(time)),
    begin: async (topic: string) => quizSession.parse(await read<QuizSession>('/sessions', bossOf(topic))),
    finish: (id: string) => read<SessionResult>(`/sessions/${id}/finish`, {}),
    look: async () => {
      const path = await read<PathReply>('/path');
      const topics = path.subtests.flatMap((subtest) => subtest.topics);
      return { path, topics, of: (topic: string) => topics.find(({ id }) => id === topic)! };
    },
  };
}
const bossOf = (topic: string) => ({ id: randomUUID(), kind: 'boss', topic, count: 10 });
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

/** Right answers in a practice, by `ids` of questions or that many about questions that no longer exist. */
async function practised(user: string, topic: string, ids: string[] | number, time: string) {
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, started_at, finished_at)
       values (gen_random_uuid(), $1, 'practice', '[]', $4, $4) returning id)
     insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, s.id, q::uuid, 1, $2, 'x', 1, true, 1000, $4 from s, unnest($3::text[]) q`,
    [user, topic, typeof ids === 'number' ? Array.from({ length: ids }, () => randomUUID()) : ids, time],
  );
}
/** Answers the first questions of a session, one letter each: r is right, w is wrong. */
const answered = (session: QuizSession, letters: string, time: string) =>
  owner.query(
    `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), x.user_id, x.id, q.id, q.version, q.topic_id, q.skill_id, 1, a.letter = 'r', 1000, $3
     from learner.sessions x, unnest($2::uuid[], string_to_array($4, null)) a(question, letter)
     join public.questions q on q.id = a.question where x.id = $1`,
    [session.id, session.questions.slice(0, letters.length).map((q) => q.id), time, letters],
  );
/** The place of the right option, from the bank. */
async function rightOf(questionId: string): Promise<number> {
  const { rows } = await owner.query<{ position: number }>(
    'select position from public.question_options where question_id = $1 and is_correct', [questionId],
  );
  return rows[0]!.position;
}
const bossXp = async (user: string) =>
  (await owner.query(`select ref, xp from learner.xp_events where user_id = $1 and kind = 'boss' order by ref`, [user])).rows;
const bossesOf = async (user: string) =>
  (await owner.query<{ id: string }>(`select id from learner.sessions where user_id = $1 and kind = 'boss'`, [user])).rows.map(({ id }) => id);

interface Fact { id: string; topic: string; level: string; stimulus: string | null }
/** Every live question of a topic that the app can show, written apart from the code. */
async function liveIn(topic: string): Promise<Fact[]> {
  const { rows } = await owner.query<Fact>(
    `select q.id, q.topic_id as topic, q.stimulus_id as stimulus,
       case when q.difficulty < 3 then 'easy' when q.difficulty = 3 then 'medium' else 'hard' end as level
     from public.questions q
     where q.status in ('checked', 'verified') and q.topic_id = $1 order by q.slug`,
    [topic],
  );
  return rows;
}

test.concurrent('a boss opens after 20 answers and one lesson, and five starts at once give one, with 10 fitting questions', async () => {
  const app = appFor(opener, '2027-01-05T10:00:00+08:00');
  const analogies = await liveIn('word-analogy');
  const seen = analogies.slice(0, 19).map(({ id }) => id);
  // Nothing of another member counts.
  await practised(other, 'word-analogy', 20, '2027-01-05T09:00:00+08:00');
  await practised(other, 'number-sequence', 20, '2027-01-05T09:00:00+08:00');
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'which-way', '2027-01-05')`, [other]);
  await owner.query(`insert into learner.xp_events (user_id, kind, ref, xp, earned_at) values ($1, 'boss', 'word-analogy', 75, '2027-01-05')`, [other]);
  await practised(opener, 'word-analogy', seen, '2027-01-05T09:00:00+08:00');
  await practised(opener, 'reading-comprehension', 19, '2027-01-05T09:00:00+08:00');

  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'point-to-proof', '2027-01-05')`, [opener]);

  let look = await app.look();
  expect(look.path.next).toBe('word-meaning'); // the first topic, still far from its boss
  expect(look.of('number-sequence')).toMatchObject({ boss: 'closed', answers: 0 });
  expect(look.of('word-analogy')).toEqual({
    id: 'word-analogy', name: 'Word analogy', live: analogies.length, answers: 19, boss: 'closed', open: null,
    lesson: { slug: 'exact-sentence', title: 'Make the sentence exact' },
  });
  expect(look.of('reading-comprehension')).toMatchObject({ boss: 'closed', answers: 19, lesson: null });
  const { rows: order } = await owner.query<{ id: string }>('select id from public.topics order by sort');
  expect(look.topics.map(({ id }) => id)).toEqual(order.map(({ id }) => id));

  // The 20th answer, and then the second lesson of the topic. A lesson that she only began is not enough.
  await practised(opener, 'word-analogy', 1, '2027-01-05T09:10:00+08:00');
  await practised(opener, 'reading-comprehension', 1, '2027-01-05T09:10:00+08:00');
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, step) values ($1, 'exact-sentence', 3)`, [opener]);
  look = await app.look();
  expect([look.of('word-analogy').boss, look.of('reading-comprehension').boss]).toEqual(['closed', 'ready']);
  expect(await refusal(await app.ask('/sessions', bossOf('word-analogy')))).toEqual([400, 'invalid']);
  expect(await refusal(await app.ask('/sessions', bossOf('no-such-topic')))).toEqual([404, 'not_found']);
  expect(await bossesOf(opener)).toEqual([]);
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'which-way', '2027-01-05')`, [opener]);
  expect((await app.look()).of('word-analogy')).toMatchObject({ boss: 'ready', lesson: null });

  const started = await Promise.all(Array.from({ length: 5 }, () => app.begin('word-analogy')));
  for (const session of started) expect(session).toEqual(started[0]);
  const { id, questions, ...rest } = started[0]!;
  expect(rest).toEqual({ kind: 'boss', finishedAt: null, feedback: {} });
  expect(await bossesOf(opener)).toEqual([id]);
  const facts = questions.map((q) => analogies.find((a) => a.id === q.id));
  expect(new Set(facts).size).toBe(10);
  expect(questions.some((q) => seen.includes(q.id))).toBe(false);
  const levels = (level: string) => facts.filter((fact) => fact!.level === level).length;
  expect([levels('easy'), levels('medium'), levels('hard')]).toEqual([3, 4, 3]);
  const text = await (await app.ask(`/sessions/${id}`)).text();
  expect(text).not.toMatch(/"(answer|solution|rationales?|trap|source|snapshot|difficulty|correct|is_correct)"/);
  look = await app.look();
  expect(look.path.next).toBe('word-analogy');
  expect(look.of('word-analogy')).toMatchObject({ boss: 'open', open: { id, answered: 0, total: 10 } });

  // Questions about one passage stay together, and only the last passage may be cut.
  const passages = await liveIn('reading-comprehension');
  const reading = (await app.begin('reading-comprehension')).questions.map((q) => passages.find((p) => p.id === q.id)!.stimulus);
  const groups = reading.filter((stimulus, i) => stimulus !== reading[i - 1]);
  expect([reading.length, new Set(groups).size]).toEqual([10, groups.length]);
  const cut = groups.filter((group) => reading.filter((r) => r === group).length < passages.filter((p) => p.stimulus === group).length);
  expect(cut.length).toBeLessThanOrEqual(1);

  expect(await refusal(await appFor(other, '2027-01-05T10:00:00+08:00').ask(`/sessions/${id}`))).toEqual([404, 'not_found']);
  const stranger = appFor(`test-${run}-boss-stranger`, '2027-01-05T10:00:00+08:00');
  expect(await refusal(await stranger.ask('/path'))).toEqual([403, 'not_member']);
  expect(await refusal(await stranger.ask('/sessions', bossOf('word-meaning')))).toEqual([403, 'not_member']);
});

test.concurrent('any one finished lesson of a topic opens its boss, also a later one alone', async () => {
  const app = appFor(reader, '2027-01-05T10:00:00+08:00');
  await practised(reader, 'word-meaning', 20, '2027-01-05T09:00:00+08:00');
  expect((await app.look()).of('word-meaning')).toMatchObject({ boss: 'closed', lesson: { slug: 'sentence-proves' } });
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'praise-or-insult', '2027-01-05')`, [reader]);
  expect((await app.look()).of('word-meaning')).toMatchObject({ boss: 'ready', lesson: null });
});

test.concurrent('8 of 10 win and pay once, also for five requests at once, and a failure halfway saves nothing', async () => {
  const app = appFor(winner, '2027-01-05T10:00:00.567+08:00');
  await practised(winner, 'number-sequence', 20, '2027-01-05T09:00:00+08:00');
  await practised(winner, 'word-problems', 20, '2027-01-05T09:00:00+08:00');
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'what-is-left', '2027-01-05'), ($1, 'look-at-gaps', '2027-01-05')`, [winner]);
  const boss = await app.begin('number-sequence');
  await answered(boss, 'rrwrrwrrr', '2027-01-05T09:59:00+08:00');
  const last = boss.questions[9]!.id;
  const reply = await app.read(`/sessions/${boss.id}/answers`, { id: randomUUID(), questionId: last, chosen: await rightOf(last), ms: 9000 });
  expect(reply).toMatchObject({ correct: true });
  expect((await app.look()).of('number-sequence').open).toEqual({ id: boss.id, answered: 10, total: 10 });
  expect(await bossXp(winner)).toEqual([]);

  let paid = 0;
  const dying: Db = {
    ...db,
    withUser: (user, work) => db.withUser(user, (tx, member) => work(new Proxy(tx, {
      get: (target, name) => name !== 'query' ? Reflect.get(target, name) : async (sql: string, values?: unknown[]) => {
        const result = await target.query(sql, values);
        if (!sql.includes('insert into learner.xp_events')) return result;
        paid++;
        throw new Error('lost');
      },
    }), member)),
  };
  expect((await appFor(winner, '2027-01-05T10:00:00+08:00', dying).ask(`/sessions/${boss.id}/finish`, {})).status).toBe(503);
  expect(paid).toBe(1);
  expect(await bossXp(winner)).toEqual([]);
  expect((await app.read<QuizSession>(`/sessions/${boss.id}`)).finishedAt).toBeNull();

  const won = { answered: 10, correct: 8, boss: { topic: { id: 'number-sequence', name: 'Number sequence' }, won: true, xp: 75 } };
  const replies = await Promise.all(Array.from({ length: 5 }, () => app.finish(boss.id)));
  for (const result of replies) expect(sessionResult.parse(result)).toEqual(won);
  app.setTime('2027-01-07T10:00:00+08:00');
  expect(await app.finish(boss.id)).toEqual(won);
  expect(await bossXp(winner)).toEqual([{ ref: 'number-sequence', xp: 75 }]);
  expect((await app.look()).of('number-sequence')).toMatchObject({ boss: 'beaten', open: null });
  const again = await app.begin('number-sequence');
  expect([again.id, again.finishedAt]).toEqual([boss.id, '2027-01-05T02:00:00.567Z']);

  const perfect = await app.begin('word-problems');
  await answered(perfect, 'rrrrrrrrrr', '2027-01-07T10:00:00+08:00');
  expect(await app.finish(perfect.id)).toMatchObject({ correct: 10, boss: { won: true, xp: 75 } });
  expect(await bossXp(winner)).toEqual([{ ref: 'number-sequence', xp: 75 }, { ref: 'word-problems', xp: 75 }]);
});

test.concurrent('7 of 10 lose and take nothing away, and the next try comes with the next day in Manila', async () => {
  const app = appFor(loser, '2027-01-05T23:58:00+08:00');
  await owner.query(`insert into learner.lesson_progress (user_id, lesson_slug, completed_at) values ($1, 'what-next', '2027-01-05')`, [loser]);
  await practised(loser, 'environment', 20, '2027-01-05T09:00:00+08:00');
  await owner.query(`insert into learner.xp_events (user_id, kind, ref, xp, earned_at) values ($1, 'correct', 'x', 10, '2027-01-05')`, [loser]);
  const boss = await app.begin('environment');
  await answered(boss, 'rrrrrrrww', '2027-01-05T23:57:00+08:00');
  const before = await app.read<Me>('/me');
  const last = boss.questions[9]!.id;
  const miss = { id: randomUUID(), questionId: last, chosen: ((await rightOf(last)) % 4) + 1, ms: 9000 };
  expect(await app.read(`/sessions/${boss.id}/answers`, miss)).toMatchObject({ correct: false, review: { dueOn: '2027-01-06', streak: 0 } });
  const lost = { answered: 10, correct: 7, boss: { topic: { id: 'environment', name: 'Environment management and protection' }, won: false, xp: 0 } };
  expect([await app.finish(boss.id), await app.finish(boss.id)]).toEqual([lost, lost]);
  const after = await app.read<Me>('/me');
  expect([after.xp, after.streak]).toEqual([before.xp, before.streak]);
  expect(before.streak!.days).toBe(1);
  expect(await bossXp(loser)).toEqual([]);

  expect((await app.look()).of('environment')).toMatchObject({ boss: 'waiting', open: null });
  expect((await app.begin('environment')).id).toBe(boss.id);
  app.setTime('2027-01-06T00:01:00+08:00');
  expect((await app.look()).of('environment').boss).toBe('ready');
  const second = await app.begin('environment');
  expect(second.id).not.toBe(boss.id);
  expect(second.questions.filter((q) => boss.questions.some(({ id }) => id === q.id))).toEqual([]);

  // The last question is withdrawn. Her other nine answers aren't enough, but this try doesn't count.
  await owner.query(
    `update learner.sessions set items = jsonb_set(items, '{9,question_id}', to_jsonb(gen_random_uuid()::text)) where id = $1`, [second.id],
  );
  await answered(second, 'rrrrrrrww', '2027-01-06T00:01:00+08:00');
  expect(await app.finish(second.id)).toMatchObject({ answered: 9, correct: 7, boss: { won: false, xp: 0 } });
  expect((await app.look()).of('environment').boss).toBe('ready');
  const third = await app.begin('environment');
  expect(await bossesOf(loser)).toHaveLength(3);

  // Without the module there are no bosses, and one from before still ends.
  const now = new Date('2027-01-06T00:02:00+08:00');
  const wanted = { ...bossOf('environment'), kind: 'boss' as const };
  await expect(db.withUser(loser, (tx) => startSession(tx, loser, wanted, now, () => {}))).rejects.toMatchObject({ code: 'invalid' });
  expect(await db.withUser(loser, (tx) => finishSession(tx, loser, third.id, now))).toEqual({ answered: 0, correct: 0 });
});
