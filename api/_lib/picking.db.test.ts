// Which questions she gets, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  feedback, quizSession, sessionResult, today, type Feedback, type QuizSession, type SessionResult, type Today,
} from '../../shared/quiz.js';
import { createApp } from './app.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-pick-her`;
const other = `test-${run}-pick-other`;
/** Each of these takes the starting test once. */
const [taker, racer, second] = ['taker', 'racer', 'second'].map((name) => `test-${run}-pick-${name}`) as [string, string, string];
const members = [her, other, taker, racer, second];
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

/** The topics and levels of these questions, from the bank. */
const factsOf = async ({ questions }: QuizSession) =>
  (
    await owner.query<{ id: string; topic: string; subtest: string; level: string; stimulus: string | null; shared: boolean }>(
      `select q.id, q.topic_id as topic, t.subtest_id as subtest, q.stimulus_id as stimulus,
         case when q.difficulty < 3 then 'easy' when q.difficulty = 3 then 'medium' else 'hard' end as level,
         (select count(*) > 1 from public.questions o where o.stimulus_id = q.stimulus_id) as shared
       from (select q.* ${allowed}) q join public.topics t on t.id = q.topic_id where q.id = any($1)`,
      [questions.map((q) => q.id)],
    )
  ).rows;
const countBy = (list: string[]) => {
  const counts: Record<string, number> = {};
  for (const one of list) counts[one] = (counts[one] ?? 0) + 1;
  return counts;
};
/** Every key in a value, at any depth. */
const keysOf = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)]
    : [];
const startingTest = () => ({ id: randomUUID(), kind: 'diagnostic', count: 40 });
const diagnosticOf = async (user: string) => today.parse(await json<Today>(await send('/today', null, user))).diagnostic;
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

test('the starting test has 10 live questions from each subtest, from all topics and levels, and gives nothing away', async () => {
  const session = await json<QuizSession>(await send('/sessions', startingTest()));
  expect(quizSession.parse(session)).toMatchObject({ kind: 'diagnostic', finishedAt: null, feedback: {} });
  const facts = await factsOf(session);
  expect([session.questions.length, facts.length]).toEqual([40, 40]);
  const subtests = await owner.query<{ id: string; topics: number }>(
    'select subtest_id as id, count(*)::int as topics from public.topics group by 1',
  );
  expect(subtests.rows).toHaveLength(4);
  for (const { id, topics } of subtests.rows) {
    const own = facts.filter((f) => f.subtest === id);
    expect(countBy(own.map((f) => f.level)), id).toEqual({ easy: 3, medium: 4, hard: 3 });
    const places = Object.values(countBy(own.map((f) => f.topic)));
    expect(places, id).toHaveLength(topics);
    expect(Math.max(...places) - Math.min(...places), id).toBeLessThanOrEqual(1);
  }
  for (const topic of new Set(facts.map((f) => f.topic)))
    expect(new Set(facts.filter((f) => f.topic === topic && f.shared).map((f) => f.stimulus)).size, topic).toBeLessThanOrEqual(1);
  const publicKeys = [
    'id', 'kind', 'finishedAt', 'questions', 'feedback', 'version', 'topic', 'skill', 'stem', 'stimulus', 'options', 'position',
    'body', 'visual', 'data', 'title', 'paragraphs', 'caption', 'columns', 'rows', 'renderer', 'figures', 'dot', 'bars',
  ];
  expect(keysOf(session).filter((key) => !publicKeys.includes(key))).toEqual([]);
});

test('there is one starting test for each member, however often it is started, also after its end', async () => {
  expect(await diagnosticOf(racer)).toBeNull();
  const replies = await Promise.all(Array.from({ length: 5 }, () => send('/sessions', startingTest(), racer)));
  const sessions = await Promise.all(replies.map((reply) => json<QuizSession>(reply)));
  const { id } = sessions[0]!;
  for (const session of sessions) expect(session).toEqual(sessions[0]);
  const { rows } = await owner.query('select id from learner.sessions where user_id = $1', [racer]);
  expect(rows).toEqual([{ id }]);
  expect(await diagnosticOf(racer)).toEqual({ id, answered: 0, total: 40, finished: false });

  await json(await send(`/sessions/${id}/finish`, {}, racer));
  expect(await diagnosticOf(racer)).toEqual({ id, answered: 0, total: 40, finished: true });
  const again = await json<QuizSession>(await send('/sessions', startingTest(), racer));
  expect([again.id, again.finishedAt]).toEqual([id, now.toISOString()]);

  expect((await json<QuizSession>(await send('/sessions', startingTest(), second))).id).not.toBe(id);
  expect(await refusal(await send(`/sessions/${id}`, null, second))).toEqual([404, 'not_found']);
  expect(await refusal(await send('/sessions', startingTest(), `test-${run}-stranger`))).toEqual([403, 'not_member']);
});

test('its answers count, pay and come back like those of a practice, and its result equals a separate count', async () => {
  const session = await json<QuizSession>(await send('/sessions', startingTest(), taker));
  const [missed, known] = session.questions as [QuizSession['questions'][number], QuizSession['questions'][number]];
  const { rows: right } = await owner.query<{ id: string; position: number; xp: number }>(
    `select q.id, o.position, case when q.difficulty >= 4 then 15 else 10 end as xp
     from public.questions q join public.question_options o on o.question_id = q.id and o.is_correct where q.id = any($1)`,
    [[missed.id, known.id]],
  );
  const rightOf = (id: string) => right.find((r) => r.id === id)!;
  const answer = (questionId: string, chosen: number) => ({ id: randomUUID(), questionId, chosen, ms: 9000 });
  const post = async (body: object) => json<Feedback>(await send(`/sessions/${session.id}/answers`, body, taker));

  const miss = await post(answer(missed.id, (rightOf(missed.id).position % 4) + 1));
  expect(feedback.parse(miss)).toMatchObject({
    correct: false, answer: rightOf(missed.id).position, xp: 0, card: null, review: { dueOn: '2027-01-06', streak: 0, mastered: false },
  });
  const body = answer(known.id, rightOf(known.id).position);
  const hit = await post(body);
  expect(feedback.parse(hit)).toMatchObject({ correct: true, xp: rightOf(known.id).xp, card: null, review: null });
  expect(await post(body)).toEqual(hit);

  const mistakes = await owner.query('select question_id as id, due_on as "dueOn" from learner.mistakes where user_id = $1', [taker]);
  expect(mistakes.rows).toEqual([{ id: missed.id, dueOn: '2027-01-06' }]);
  const xp = await owner.query('select kind, ref, xp from learner.xp_events where user_id = $1', [taker]);
  expect(xp.rows).toEqual([{ kind: 'correct', ref: known.id, xp: rightOf(known.id).xp }]);

  // Opened again, it is the same test with the saved feedback.
  expect(await json(await send(`/sessions/${session.id}`, null, taker))).toEqual({
    ...session, feedback: { [missed.id]: miss, [known.id]: hit },
  });
  expect(await diagnosticOf(taker)).toEqual({ id: session.id, answered: 2, total: 40, finished: false });

  // The other answers, but for the last three questions.
  await owner.query(
    `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), x.user_id, x.id, q.id, q.version, q.topic_id, q.skill_id, 1, place % 3 > 0, 1000, $2
     from learner.sessions x, jsonb_array_elements(x.items) with ordinality i(item, place)
     join public.questions q on q.id = (i.item->>'question_id')::uuid where x.id = $1 and place between 3 and 37`,
    [session.id, now],
  );
  const finish = async () => json<SessionResult>(await send(`/sessions/${session.id}/finish`, {}, taker));
  const result = await finish();
  expect(sessionResult.parse(result)).toEqual(result);
  const { rows: counted } = await owner.query(
    `select s.id, s.name, sum(1)::int as answered, sum(a.correct::int)::int as correct from learner.attempts a, public.topics t, public.subtests s
     where a.user_id = $1 and t.id = a.topic_id and s.id = t.subtest_id group by s.id order by s.sort`,
    [taker],
  );
  const sum = (key: 'answered' | 'correct') => counted.reduce((total, row) => total + row[key], 0);
  expect(counted).toHaveLength(4);
  expect(result).toEqual({ answered: 37, correct: sum('correct'), subtests: counted });
  expect(sum('answered')).toBe(37);
  expect(await finish()).toEqual(result);

  const practice = await json<QuizSession>(await send('/sessions', { id: randomUUID(), kind: 'practice', count: 1 }, taker));
  expect(await json(await send(`/sessions/${practice.id}/finish`, {}, taker))).toEqual({ answered: 0, correct: 0 });
});
