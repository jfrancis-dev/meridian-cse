// Her progress, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { formats } from '../../../shared/formats.js';
import type { Counted, Progress } from '../../../shared/progress.js';
import type { Feedback, QuizSession } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [her, other, fresh] = ['her', 'other', 'fresh'].map((name) => `test-${run}-progress-${name}`) as [string, string, string];
const members = [her, other, fresh];

interface BankTopic {
  id: string; name: string; subtest: string; subtestName: string; skills: { id: string; name: string }[];
}
/** In the bank's order. */
let bank: BankTopic[];
let db: Db;
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.connect();
  await owner.query('insert into learner.members (user_id) select unnest($1::text[])', [members]);
  const { rows } = await owner.query<BankTopic>(
    `select t.id, t.name, b.id as subtest, b.name as "subtestName",
       json_agg(json_build_object('id', k.id, 'name', k.name) order by k.name, k.id) as skills
     from public.topics t join public.subtests b on b.id = t.subtest_id join public.skills k on k.topic_id = t.id
     group by t.id, b.id order by t.sort`,
  );
  bank = rows;
});
afterAll(async () => {
  for (const table of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

function appFor(user: string) {
  const clock = () => new Date('2027-01-06T10:00:00+08:00');
  const app = createApp({ db, verifyToken: async () => user, signIn: new Hono(), clock, log: () => {} });
  const ask = (path: string, body?: object) =>
    app.request(`/api${path}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
  const read = async <T>(path: string, body?: object) => {
    const response = await ask(path, body);
    expect(response.status, path).toBe(200);
    return (await response.json()) as T;
  };
  return { ask, read, progress: () => read<Progress>('/progress') };
}

/**
 * One answer for each of these skills, from a practice, a review and a starting test. Many have the same moment. Every
 * seventh question is made up, so it is not in the bank, as if it had been withdrawn.
 */
async function insertAnswers(user: string, places: { topic: string; skill: string; right?: boolean }[]) {
  await owner.query(
    `with s as (insert into learner.sessions (id, user_id, kind, items, finished_at)
         select gen_random_uuid(), $1, kind, '[]', '2027-01-05' from unnest(array['practice', 'review', 'diagnostic']) kind returning id),
       numbered as (select id, row_number() over () - 1 as n from s),
       live as (select id, row_number() over (order by id) as n from public.questions),
       places as (select *, ('x' || substr(md5(n::text), 1, 7))::bit(28)::int as dice
         from unnest($2::text[], $3::text[], $4::boolean[]) with ordinality as p (topic, skill, answer, n))
     insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
     select gen_random_uuid(), $1, numbered.id, case when p.n % 7 = 0 then gen_random_uuid() else live.id end, 1, p.topic, p.skill, 1,
       coalesce(p.answer, p.dice % 100 < 60), 1000 + p.dice % 150000, '2027-01-05'::timestamptz + p.dice % 40 * interval '1 minute'
     from places p join numbered on numbered.n = p.n % 3 join live on live.n = p.n / 3 + 1`,
    [user, places.map((p) => p.topic), places.map((p) => p.skill), places.map((p) => p.right ?? null)],
  );
}

/** What the reply must be, counted in another way: one limited query for each topic and skill, and the rest here. */
async function expected(user: string): Promise<Progress> {
  interface Row {
    id: string; answers: number; missed: boolean; correct: boolean[] | null; ms: number[] | null;
  }
  const countIn = async (table: 'topics' | 'skills', column: 'topic_id' | 'skill_id') => {
    const { rows } = await owner.query<Row>(
      `select x.id, (select count(*)::int from learner.attempts where user_id = $1 and ${column} = x.id) as answers,
         exists (select 1 from learner.attempts where user_id = $1 and ${column} = x.id and correct = false) as missed, newest.*
       from public.${table} x
       cross join lateral (select array_agg(correct) as correct, array_agg(ms) as ms from (
         select correct, ms from learner.attempts where user_id = $1 and ${column} = x.id
         order by answered_at desc, id desc limit 20) latest) newest`,
      [user],
    );
    return new Map(rows.map((row) => [row.id, row]));
  };
  const [topics, skills] = [await countIn('topics', 'topic_id'), await countIn('skills', 'skill_id')];
  const live = await db.withUser(user, async (tx) =>
    (await tx.query<{ topic: string; skill: string }>(
      `select topic_id as topic, skill_id as skill from public.questions q
       where stimulus_id is null or exists (select 1 from public.stimuli s where s.id = q.stimulus_id and s.kind = any($1))`,
      [Object.keys(formats)],
    )).rows);
  const counted = ({ id, name }: { id: string; name: string }, { answers, correct, ms }: Row): Counted => {
    const sorted = [...(ms ?? [])].sort((a, b) => a - b);
    const median = (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.ceil((sorted.length - 1) / 2)]!) / 2;
    const lately = { of: sorted.length, right: correct?.filter(Boolean).length ?? 0, seconds: Math.round(median / 1000) };
    return { id, name, answers, lately: answers < 10 ? null : lately };
  };
  const all = bank
    .map((topic) => ({
      subtest: { id: topic.subtest, name: topic.subtestName },
      topic: {
        ...counted(topic, topics.get(topic.id)!),
        live: live.filter((q) => q.topic === topic.id).length,
        missed: topics.get(topic.id)!.missed,
        skills: topic.skills
          .filter(({ id }) => skills.get(id)!.answers > 0 || live.some((q) => q.skill === id))
          .map((skill) => counted(skill, skills.get(skill.id)!)),
      },
    }))
    .filter(({ topic }) => topic.live > 0 || topic.answers > 0);
  const lowest = all
    .filter(({ topic }) => topic.live > 0 && topic.lately)
    .sort((a, b) => a.topic.lately!.right * b.topic.lately!.of - b.topic.lately!.right * a.topic.lately!.of);
  const { rows: [total] } = await owner.query<{ n: number }>('select count(*)::int as n from learner.attempts where user_id = $1', [user]);
  return {
    answers: total!.n,
    next: lowest[0]?.topic.id ?? null,
    subtests: [...new Set(bank.map((topic) => topic.subtest))]
      .map((id) => all.filter(({ subtest }) => subtest.id === id))
      .filter((group) => group.length > 0)
      .map((group) => ({ ...group[0]!.subtest, topics: group.map(({ topic }) => topic) })),
  };
}

test('every number of 3,000 answers equals a separate count, and a reply takes less than 2 seconds', async () => {
  const places = (topic: number, skill: number, count: number, right?: boolean) =>
    Array.from({ length: count }, () => ({ topic: bank[topic]!.id, skill: bank[topic]!.skills[skill]!.id, right }));
  const edges = [
    ...places(0, 0, 9), ...places(0, 1, 10), ...places(0, 2, 20), ...places(0, 3, 21),
    ...places(1, 0, 9, false), // the lowest, but too few
    ...places(2, 0, 10), ...places(3, 0, 20), ...places(4, 0, 21),
  ]; // and nothing in the sixth
  const rest = bank.slice(6).flatMap((topic) => topic.skills.map((skill) => ({ topic: topic.id, skill: skill.id })));
  const more = Array.from({ length: 3000 - edges.length }, (_, i) => rest[(i * i) % rest.length]!);
  await insertAnswers(her, [...edges, ...more]);
  await insertAnswers(other, [...edges, ...more].slice(0, 600).map((place) => ({ ...place, right: false })));

  const app = appFor(her);
  const started = performance.now();
  const reply = await app.progress();
  const took = performance.now() - started;
  expect(reply).toEqual(await expected(her));
  expect(took).toBeLessThan(2000);
  expect(await app.progress()).toEqual(reply);

  expect(reply.answers).toBe(3000);
  const topics = reply.subtests.flatMap((subtest) => subtest.topics);
  const of = (all: Counted[]) => all.map(({ answers, lately }) => [answers, lately?.of]);
  expect(of(topics).slice(0, 6)).toEqual([[60, 20], [9, undefined], [10, 10], [20, 20], [21, 20], [0, undefined]]);
  expect(of(topics[0]!.skills).slice(0, 4)).toEqual([[9, undefined], [10, 10], [20, 20], [21, 20]]);
  expect(topics.find(({ id }) => id === reply.next)?.lately).not.toBeNull();
  expect(await appFor(other).progress()).toEqual(await expected(other));
});

test('a new member has no numbers, an answer sent twice counts once, and a stranger gets nothing', async () => {
  const app = appFor(fresh);
  const empty = await app.progress();
  expect(empty).toEqual(await expected(fresh));
  expect(empty).toMatchObject({ answers: 0, next: null });
  const topics = empty.subtests.flatMap((subtest) => subtest.topics);
  expect(topics.length).toBeGreaterThan(10);
  for (const topic of topics) {
    expect(topic.live).toBeGreaterThan(0);
    for (const one of [topic, ...topic.skills]) expect(one).toMatchObject({ answers: 0, lately: null });
  }

  const start = (body: object) => app.read<QuizSession>('/sessions', { id: randomUUID(), count: 1, ...body });
  const practice = await start({ kind: 'practice', topic: topics[0]!.id });
  const { id: questionId, version } = practice.questions[0]!;
  const { rows: [saved] } = await owner.query<{ options: { correct: boolean }[] }>(
    `select snapshot->'options' as options from public.question_versions where question_id = $1 and version = $2`, [questionId, version]);
  const wrong = saved!.options.findIndex((option) => !option.correct) + 1;
  const answer = { id: randomUUID(), questionId, chosen: wrong, ms: 41_200 };
  for (let i = 0; i < 2; i++)
    expect((await app.read<Feedback>(`/sessions/${practice.id}/answers`, answer)).correct).toBe(false);
  const first = async () => (await app.progress()).subtests[0]!.topics[0]!;
  expect(await first()).toMatchObject({ id: topics[0]!.id, answers: 1, lately: null, missed: true });

  const retry = await start({ kind: 'review', question: questionId });
  await app.read(`/sessions/${retry.id}/answers`, { ...answer, id: randomUUID() });
  expect(await first()).toMatchObject({ answers: 2 });
  expect(await app.progress()).toEqual(await expected(fresh));

  const refused = await appFor(`test-${run}-progress-stranger`).ask('/progress');
  expect([refused.status, (await refused.json()).error]).toEqual([403, 'not_member']);
});

test('every trap in the bank is words joined by hyphens, as `trapName` in the web app needs it', async () => {
  const { rows } = await owner.query<{ trap: string }>('select distinct trap_type as trap from public.questions where trap_type is not null');
  expect(rows.length).toBeGreaterThan(1000);
  expect(rows.map(({ trap }) => trap).filter((trap) => !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(trap))).toEqual([]);
});
