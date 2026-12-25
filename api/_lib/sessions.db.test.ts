// The practice routes, through the real app, against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { publicQuestion } from '../../shared/question.js';
import { quizSession, topicList, type QuizSession, type TopicList } from '../../shared/quiz.js';
import { createApp } from './app.js';
import { systemClock } from './clock.js';
import { createDb, type Db } from './db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const her = `test-${run}-her`;
const other = `test-${run}-other`;
const stranger = `test-${run}-stranger`;

let db: Db;
let app: ReturnType<typeof createApp>;
let logs: string[] = [];
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  // The token is the user id here. token.test.ts covers real tokens.
  app = createApp({
    db, verifyToken: async (header) => header!, signIn: new Hono(), clock: systemClock, log: (line) => logs.push(line),
  });
  await owner.connect();
  await owner.query('insert into learner.members (user_id) values ($1), ($2)', [her, other]);
});

afterAll(async () => {
  for (const table of ['attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [[her, other]]);
  await owner.end();
  await db.close();
});

const get = (path: string, user = her) => app.request(`/api${path}`, { headers: { authorization: user } });
const post = (body: object, user = her) =>
  app.request('/api/sessions', { method: 'POST', headers: { authorization: user }, body: JSON.stringify(body) });
const practice = (change: object = {}) => ({ id: randomUUID(), kind: 'practice', count: 10, ...change });

async function started(body: object, user = her): Promise<QuizSession> {
  const response = await post(body, user);
  expect(response.status).toBe(200);
  return (await response.json()) as QuizSession;
}
async function opened(id: string): Promise<QuizSession> {
  const response = await get(`/sessions/${id}`);
  expect(response.status).toBe(200);
  return (await response.json()) as QuizSession;
}
/** Saves a session with exactly these items. */
async function saved(items: { question_id: string; version: number; order: number[] }[], user = her) {
  const id = randomUUID();
  await owner.query(`insert into learner.sessions (id, user_id, kind, items) values ($1, $2, 'practice', $3)`, [
    id, user, JSON.stringify(items),
  ]);
  return id;
}
const refusal = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

// Written apart from the code: every live question.
const allowed = `from public.questions q where q.status in ('checked', 'verified')`;

/** Every key in a value, at any depth. */
const keysOf = (value: unknown): string[] =>
  value && typeof value === 'object'
    ? [...(Array.isArray(value) ? [] : Object.keys(value)), ...Object.values(value).flatMap(keysOf)]
    : [];

describe('questions', () => {
  test('all allowed questions load, with the text and option order of their version', async () => {
    const { rows } = await owner.query(`select q.id, q.version, q.slug ${allowed} order by q.slug`);
    expect(rows).toHaveLength(1700);
    const id = await saved(rows.map((r) => ({ question_id: r.id, version: r.version, order: [3, 1, 4, 2] })));
    logs = [];
    const { questions } = await opened(id);
    expect(questions.map((q) => q.id)).toEqual(rows.map((r) => r.id));
    expect(logs.join()).not.toContain('skipped');

    const versions = await owner.query(
      `select v.question_id as id, v.snapshot from learner.sessions x, jsonb_array_elements(x.items) i
       join public.question_versions v on v.question_id = (i->>'question_id')::uuid and v.version = (i->>'version')::int
       where x.id = $1`,
      [id],
    );
    const bank = new Map(versions.rows.map((r) => [r.id, r.snapshot]));
    const kinds: Record<string, number> = {};
    for (const question of questions) {
      expect(publicQuestion.parse(question)).toEqual(question);
      const { topic, skill, stem, stimulus_data, options } = bank.get(question.id);
      expect(question).toMatchObject({ topic, skill, stem });
      const kind = question.stimulus?.kind ?? 'none';
      // The words of a figure or chart may state the answer, so they are not sent.
      const { alt, ...data } = stimulus_data ?? {};
      const drawn = kind === 'figure_series' || kind === 'chart';
      if (drawn) expect(alt).toEqual(expect.any(String));
      expect(question.stimulus?.data ?? null).toEqual(drawn ? data : stimulus_data);
      expect(question.options).toEqual(
        [3, 1, 4, 2].map((position) => ({ position, body: options[position - 1].body, visual: options[position - 1].visual ?? null })),
      );
      kinds[kind] = (kinds[kind] ?? 0) + 1;
    }
    expect(Object.keys(kinds).sort()).toEqual(['chart', 'figure_series', 'none', 'passage', 'table']);
  });

  test('each topic gives 10 questions of that topic only, and a skill gives only that skill', async () => {
    const { topics } = (await (await get('/topics')).json()) as TopicList;
    expect(topics).toHaveLength(17);
    const sessions = await Promise.all(topics.map((topic) => started(practice({ topic: topic.id }))));
    for (const [index, topic] of topics.entries()) {
      const { questions } = sessions[index]!;
      expect(questions).toHaveLength(10);
      expect(new Set(questions.map((q) => q.topic))).toEqual(new Set([topic.id]));
    }
    const skill = topics[0]!.skills[0]!;
    const { questions } = await started(practice({ topic: topics[0]!.id, skill: skill.id, count: 50 }));
    expect(questions).toHaveLength(Math.min(skill.live, 50));
    expect(new Set(questions.map((q) => q.skill))).toEqual(new Set([skill.id]));
  });

  test('charts and figures are picked: their skills give all their live questions', async () => {
    const kindsOf = async (skill: string) =>
      (await started(practice({ skill, count: 50 }))).questions.map((q) => q.stimulus?.kind);
    const claims = await kindsOf('data-claims');
    expect(claims).toHaveLength(13);
    expect(claims.filter((kind) => kind === 'chart')).toHaveLength(8);
    expect(await kindsOf('logic-figure')).toEqual(Array(13).fill('figure_series'));
  });

  test('questions she answered come after the new ones, oldest first', async () => {
    const { rows } = await owner.query(
      `select q.skill_id as skill, q.topic_id as topic, array_agg(q.id::text order by q.slug) as ids ${allowed}
         and q.stimulus_id is null group by 1, 2 having count(*) between 4 and 40 order by 1 limit 1`,
    );
    const { skill, topic, ids } = rows[0];
    const session = await saved([], other);
    for (const [index, day] of [[0, 3], [1, 1], [2, 2]] as const)
      await owner.query(
        `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms, answered_at)
         values ($1, $2, $3, $4, 1, $5, $6, 1, true, 1000, $7)`,
        [randomUUID(), other, session, ids[index], topic, skill, `2026-12-0${day}T00:00:00Z`],
      );
    const { questions } = await started(practice({ skill, count: 50 }), other);
    expect(questions.slice(-3).map((q) => q.id)).toEqual([ids[1], ids[2], ids[0]]);
  });
});

describe('a session', () => {
  test('never changes: the request that made it and two later ones give the same body', async () => {
    const body = practice();
    const first = await (await post(body)).text();
    expect(quizSession.parse(JSON.parse(first))).toMatchObject({ id: body.id, kind: 'practice', finishedAt: null });
    expect(JSON.parse(first).questions).toHaveLength(10);
    expect(await (await get(`/sessions/${body.id}`)).text()).toBe(first);
    expect(await (await get(`/sessions/${body.id}`)).text()).toBe(first);
    expect(await (await post({ ...body, topic: 'logic', count: 3 })).text()).toBe(first);
  });

  test('the same request five times at once saves one row and gives five equal bodies', async () => {
    const body = practice();
    const replies = await Promise.all(Array.from({ length: 5 }, () => post(body)));
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200]);
    expect(new Set(await Promise.all(replies.map((r) => r.text()))).size).toBe(1);
    const { rows } = await owner.query('select user_id from learner.sessions where id = $1', [body.id]);
    expect(rows).toEqual([{ user_id: her }]);
  });

  test('belongs to one member, and only members get anything', async () => {
    const body = practice();
    const first = await started(body);
    expect(await refusal(await get(`/sessions/${body.id}`, other))).toEqual([404, 'not_found']);
    expect(await refusal(await post(body, other))).toEqual([404, 'not_found']);
    expect(await opened(body.id)).toEqual(first);
    for (const response of [post(practice(), stranger), get(`/sessions/${body.id}`, stranger), get('/topics', stranger)])
      expect(await refusal(await response)).toEqual([403, 'not_member']);
  });

  test('that does not exist, or without questions to pick, is not found', async () => {
    for (const response of [
      get(`/sessions/${randomUUID()}`), get('/sessions/abc'), post(practice({ topic: 'nothing' })),
      post(practice({ topic: 'logic', skill: 'nothing' })),
    ])
      expect(await refusal(await response)).toEqual([404, 'not_found']);
  });

  test('leaves out a question that is gone, and keeps the others in order', async () => {
    const { rows } = await owner.query(`select q.id, q.version ${allowed} order by q.slug limit 3`);
    const items = rows.map((r) => ({ question_id: r.id, version: r.version, order: [1, 2, 3, 4] }));
    const gone = { question_id: randomUUID(), version: 1, order: [1, 2, 3, 4] };
    const { questions } = await opened(await saved([items[0]!, gone, items[1]!, items[2]!]));
    expect(questions.map((q) => q.id)).toEqual(rows.map((r) => r.id));
    expect((await opened(await saved([gone]))).questions).toEqual([]);
  });

  test('leaves out a question the app cannot show, and logs which one without its text', async () => {
    const { rows } = await owner.query(
      `select q.id, q.version from public.questions q join public.stimuli s on s.id = q.stimulus_id
       where s.kind = 'chart' and q.status in ('checked', 'verified') order by q.slug limit 1`,
    );
    const { id: questionId, version } = rows[0];
    // The bank has no such kind now. So the reply of the database is changed to what an unknown kind gives.
    let changed = 0;
    const unknownKind: Db = {
      ...db,
      withUser: (userId, fn) =>
        db.withUser(userId, (tx, member) =>
          fn(
            new Proxy(tx, {
              get: (target, key) =>
                key === 'query'
                  ? async (sql: string, values: unknown[]) => {
                      const result = await target.query(sql, values);
                      if (!sql.includes('question_versions') || !sql.includes('as stimulus')) return result;
                      for (const row of result.rows) {
                        row.stimulus = {};
                        changed++;
                      }
                      return result;
                    }
                  : Reflect.get(target, key),
            }),
            member,
          ),
        ),
    };
    const own: string[] = [];
    const other = createApp({
      db: unknownKind, verifyToken: async (header) => header!, signIn: new Hono(), clock: systemClock, log: (line) => own.push(line),
    });
    const id = await saved([{ question_id: questionId, version, order: [1, 2, 3, 4] }]);
    const response = await other.request(`/api/sessions/${id}`, { headers: { authorization: her } });
    expect(response.status).toBe(200);
    expect(((await response.json()) as QuizSession).questions).toEqual([]);
    expect(changed).toBe(1);
    expect(own.map((line) => JSON.parse(line))).toContainEqual({
      requestId: expect.any(String), skipped: 'format', questionId, version,
    });
  });

  test('keeps the version it started with', async () => {
    const { rows } = await owner.query(
      `select q.id, v.snapshot->>'stem' as stem, v.snapshot->'options'->0->>'body' as body
         from public.questions q
         join public.question_versions v on v.question_id = q.id and v.version = 1
         join public.question_versions n on n.question_id = q.id and n.version = 2
        where q.version = 2 and q.status in ('checked', 'verified')
          and (v.snapshot->>'stem', v.snapshot->'options'->0->>'body')
            is distinct from (n.snapshot->>'stem', n.snapshot->'options'->0->>'body')
        order by q.slug limit 5`,
    );
    expect(rows).toHaveLength(5);
    const { questions } = await opened(
      await saved(rows.map((r) => ({ question_id: r.id, version: 1, order: [1, 2, 3, 4] }))),
    );
    expect(questions.map((q) => ({ id: q.id, stem: q.stem, body: q.options[0]!.body }))).toEqual(rows);
    expect(questions.every((q) => q.version === 1)).toBe(true);
  });
});

/** `text` as it looks inside a JSON reply. */
const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

/**
 * The solutions and rationales of these questions that a reply contains. A few in the bank quote their own
 * question word for word, so a text counts only if it is not in the public text of that same question.
 */
async function revealed(reply: string, ids: string[]): Promise<string[]> {
  const { rows } = await owner.query<{ secrets: string[]; stem: string; bodies: string[]; stimulus: unknown }>(
    `select q.solution || array_agg(o.rationale) as secrets, q.stem, array_agg(o.body) as bodies, s.data as stimulus
     from public.questions q join public.question_options o on o.question_id = q.id
     left join public.stimuli s on s.id = q.stimulus_id where q.id = any($1) group by q.id, s.id`,
    [ids],
  );
  expect(rows.flatMap((r) => r.secrets)).toHaveLength(ids.length * 5);
  return rows.flatMap(({ secrets, ...own }) =>
    secrets.filter((secret) => reply.includes(inJson(secret)) && !JSON.stringify(own).includes(inJson(secret))),
  );
}

test('a rationale that quotes its own passage is no leak, and any other rationale still is', async () => {
  const { rows } = await owner.query<{ id: string; version: number; quote: string; others: string[] }>(
    `select q.id, q.version, o.rationale as quote, (select array_agg(x.rationale) from public.question_options x
         where x.question_id = q.id and x.position <> o.position) as others
     from public.questions q join public.question_options o on o.question_id = q.id
     join public.stimuli s on s.id = q.stimulus_id and s.kind = 'passage'
     where q.status in ('checked', 'verified')
       and exists (select 1 from jsonb_array_elements_text(s.data->'paragraphs') p where position(o.rationale in p) > 0)
     order by q.slug desc limit 1`,
  );
  const [{ id, version, quote, others }] = rows as [(typeof rows)[number]];
  const reply = await (await get(`/sessions/${await saved([{ question_id: id, version, order: [1, 2, 3, 4] }])}`)).text();
  expect(reply).toContain(inJson(quote)); // or this test proves nothing
  expect(await revealed(reply, [id])).toEqual([]);
  expect(others).toHaveLength(3);
  for (const other of others) expect(await revealed(reply + JSON.stringify(other), [id])).toEqual([other]);
});

test('no reply has a key or a text that reveals an answer', async () => {
  const body = practice({ count: 50 });
  const replies = [await post(body), await get(`/sessions/${body.id}`), await get('/topics')];
  const texts = await Promise.all(replies.map((r) => r.text()));
  const publicKeys = [
    'id', 'kind', 'finishedAt', 'questions', 'feedback', 'version', 'topic', 'skill', 'stem', 'stimulus', 'options', 'position',
    'body', 'visual', 'data', 'title', 'paragraphs', 'caption', 'columns', 'rows', 'renderer', 'figures', 'dot', 'bars',
    'type', 'xLabel', 'yLabel', 'unit', 'labels', 'series', 'name', 'values',
  ];
  const topicKeys = ['topics', 'id', 'name', 'subtest', 'live', 'attempts', 'accuracy', 'skills'];
  for (const [index, text] of texts.entries())
    expect(keysOf(JSON.parse(text)).filter((key) => !(index < 2 ? publicKeys : topicKeys).includes(key))).toEqual([]);

  const ids = (JSON.parse(texts[0]!) as QuizSession).questions.map((q) => q.id);
  expect(ids).toHaveLength(50);
  expect(await revealed(texts.join(), ids)).toEqual([]);
});

test('the topic list equals a separate count, with her own attempts only', async () => {
  const { rows: sample } = await owner.query(
    `select q.id, q.topic_id, q.skill_id ${allowed} and q.topic_id in ('logic', 'word-meaning') order by q.skill_id, q.slug limit 7`,
  );
  for (const [user, results] of [[her, [true, false, false, true, true, false, true]], [other, [false]]] as const) {
    const session = await saved([], user);
    for (const [index, correct] of results.entries())
      await owner.query(
        `insert into learner.attempts (id, user_id, session_id, question_id, version, topic_id, skill_id, chosen, correct, ms)
         values ($1, $2, $3, $4, 1, $5, $6, 1, $7, 1000)`,
        [randomUUID(), user, session, sample[index].id, sample[index].topic_id, sample[index].skill_id, correct],
      );
  }
  const list = topicList.parse(await (await get('/topics')).json());
  expect(list.topics).toHaveLength(17);
  expect(list.topics.flatMap((t) => t.skills)).toHaveLength(129);

  const { rows: names } = await owner.query('select id, name, subtest_id from public.topics order by sort');
  expect(list.topics.map((t) => ({ id: t.id, name: t.name, subtest_id: t.subtest.id }))).toEqual(names);

  const count = async (column: 'topic_id' | 'skill_id') => {
    const live = await owner.query(`select q.${column} as id, count(*)::int as n ${allowed} group by 1`);
    const done = await owner.query(
      `select ${column} as id, count(*)::int as n, sum(correct::int)::int as right from learner.attempts where user_id = $1 group by 1`,
      [her],
    );
    return (id: string) => {
      const mine = done.rows.find((r) => r.id === id);
      return {
        live: live.rows.find((r) => r.id === id)?.n ?? 0,
        attempts: mine?.n ?? 0,
        accuracy: mine ? mine.right / mine.n : null,
      };
    };
  };
  const [topicCount, skillCount] = [await count('topic_id'), await count('skill_id')];
  const numbers = ({ live, attempts, accuracy }: { live: number; attempts: number; accuracy: number | null }) => ({
    live, attempts, accuracy,
  });
  for (const topic of list.topics) {
    expect(numbers(topic)).toEqual(topicCount(topic.id));
    for (const skill of topic.skills) expect(numbers(skill)).toEqual(skillCount(skill.id));
  }
  expect(list.topics.reduce((sum, t) => sum + t.live, 0)).toBe(1700);
  expect(list.topics.reduce((sum, t) => sum + t.attempts, 0)).toBe(7);
});
