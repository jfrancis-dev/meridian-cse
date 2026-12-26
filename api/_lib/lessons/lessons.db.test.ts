// Lessons through the real app, against the Neon development branch as cse_app.
// The tests run side by side, so each has its own member.
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import pg from 'pg';
import { afterAll, describe, expect, test } from 'vitest';
import { lessonList } from '../../../shared/lesson-progress.js';
import { lessons, topicNames, type LessonInfo } from '../../../shared/lessons.js';
import { topicList } from '../../../shared/quiz.js';
import { createApp } from '../app.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const members: string[] = [];
const db = createDb(DATABASE_URL!);
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 5 });
const slug = lessons[0].slug;

afterAll(async () => {
  for (const name of ['xp_events', 'lesson_progress', 'members'])
    await owner.query(`delete from learner.${name} where user_id = any($1)`, [members]);
  await owner.end();
  await db.close();
});

/** A new member with her own app and clock. */
async function newLearner() {
  const user = `test-${run}-lesson-${members.length}`;
  members.push(user);
  await owner.query('insert into learner.members (user_id) values ($1)', [user]);
  let time = new Date('2027-01-05T02:00:00.000Z');
  const appWith = (database: Db) =>
    createApp({ db: database, verifyToken: async (header) => header!, signIn: new Hono(), clock: () => time, log: () => {} });
  const app = appWith(db);
  const save = (body: unknown, to: string = slug, using = app) =>
    using.request(`/api/lessons/${to}`, { method: 'PUT', headers: { authorization: user }, body: JSON.stringify(body) });
  const list = async () => {
    const response = await app.request('/api/lessons', { headers: { authorization: user } });
    expect(response.status).toBe(200);
    return lessonList.parse(await response.json()).lessons;
  };
  const rows = async () =>
    (await owner.query('select lesson_slug, step, completed_at from learner.lesson_progress where user_id = $1', [user])).rows;
  const xp = async () =>
    (await owner.query('select kind, ref, xp, earned_at from learner.xp_events where user_id = $1', [user])).rows;
  /** How many questions of each skill in this topic the app can show. */
  const live = async (topic: string) => {
    const response = await app.request('/api/topics', { headers: { authorization: user } });
    expect(response.status).toBe(200);
    const { topics } = topicList.parse(await response.json());
    return new Map(topics.find(({ id }) => id === topic)?.skills.map((skill) => [skill.id, skill.live]));
  };
  return { user, live, at: (text: string) => (time = new Date(text)), appWith, save, list, rows, xp };
}

describe.concurrent('progress', () => {
  test('her place is saved and comes back, and an unfinished lesson pays nothing', async () => {
    const her = await newLearner();
    expect(await her.list()).toEqual([]);
    for (const step of [1, 2, 99]) {
      const response = await her.save({ step, completed: false });
      expect([response.status, await response.text()]).toEqual([204, '']);
      expect(await her.list()).toEqual([{ slug, step, completed: false }]);
    }
    expect(await her.xp()).toEqual([]);
  });

  test('"completed" sent 5 times at once pays 40 once, and a repeat changes only the step', async () => {
    const her = await newLearner();
    const first = new Date('2027-01-05T02:00:00.000Z');
    const paid = [{ kind: 'lesson', ref: slug, xp: 40, earned_at: first }];
    await her.save({ step: 5, completed: false });
    const replies = await Promise.all([1, 2, 3, 4, 5].map(() => her.save({ step: 0, completed: true })));
    expect(replies.map((r) => r.status)).toEqual([204, 204, 204, 204, 204]);
    expect(await her.xp()).toEqual(paid);

    her.at('2027-01-09T02:00:00.000Z');
    await her.save({ step: 3, completed: false });
    expect(await her.list()).toEqual([{ slug, step: 3, completed: true }]);
    await her.save({ step: 0, completed: true });
    expect(await her.rows()).toEqual([{ lesson_slug: slug, step: 0, completed_at: first }]);
    expect(await her.xp()).toEqual(paid);
  });

  test('if the award fails, no progress is saved, and the same request works later', async () => {
    const her = await newLearner();
    await her.save({ step: 5, completed: false });
    const failing: Db = {
      ...db,
      withUser: (userId, fn) =>
        db.withUser(userId, (tx, member) => {
          const query = (sql: string, values: unknown[]) => {
            if (sql.includes('learner.xp_events')) throw new Error('no award');
            return tx.query(sql, values);
          };
          return fn(new Proxy(tx, { get: (target, key) => (key === 'query' ? query : Reflect.get(target, key)) }), member);
        }),
    };
    expect((await her.save({ step: 0, completed: true }, slug, her.appWith(failing))).status).toBe(503);
    expect(await her.rows()).toEqual([{ lesson_slug: slug, step: 5, completed_at: null }]);
    expect((await her.save({ step: 0, completed: true })).status).toBe(204);
    expect(await her.xp()).toHaveLength(1);
  });

  test('an unknown lesson and a bad place are refused, and nothing is saved', async () => {
    const her = await newLearner();
    const good = { step: 1, completed: false };
    for (const name of ['no-such-lesson', slug.toUpperCase(), `${slug}%20`]) {
      const response = await her.save(good, name);
      expect([response.status, (await response.json()).error]).toEqual([404, 'not_found']);
    }
    const bad = [{ step: -1 }, { step: 100 }, { step: 1.5 }, { step: '1' }, { step: null }, { completed: 'yes' }, { completed: null }];
    for (const body of [...bad.map((part) => ({ ...good, ...part })), {}, null, { step: 1 }]) {
      const response = await her.save(body);
      expect([response.status, (await response.json()).error], JSON.stringify(body)).toEqual([400, 'invalid']);
    }
    expect(await her.rows()).toEqual([]);
  });

  test('another member sees and changes nothing of hers, also not with plain SQL', async () => {
    const [her, other] = [await newLearner(), await newLearner()];
    await her.save({ step: 4, completed: false });
    expect(await other.list()).toEqual([]);
    await other.save({ step: 0, completed: true });
    expect(await her.rows()).toEqual([{ lesson_slug: slug, step: 4, completed_at: null }]);
    expect(await her.xp()).toEqual([]);

    const seen = await db.withUser(other.user, async (tx) => {
      await tx.query('update learner.lesson_progress set step = 9');
      return (await tx.query('select user_id from learner.lesson_progress')).rows;
    });
    expect(seen).toEqual([{ user_id: other.user }]);
    expect(await her.rows()).toEqual([{ lesson_slug: slug, step: 4, completed_at: null }]);
  });
});

/** The topics and skills that a lesson names, but the bank doesn't have like that. */
async function missingInBank(all: readonly Pick<LessonInfo, 'slug' | 'topic' | 'skills'>[]): Promise<string[]> {
  const { rows: topics } = await owner.query<{ id: string }>('select id from public.topics');
  const { rows: skills } = await owner.query<{ id: string; topic: string }>('select id, topic_id as topic from public.skills');
  return all.flatMap(({ slug, topic, skills: used }) => [
    ...(topics.some(({ id }) => id === topic) ? [] : [`${slug}: no topic ${topic}`]),
    ...used.filter((id) => !skills.some((s) => s.id === id && s.topic === topic)).map((id) => `${slug}: no skill ${id} in ${topic}`),
  ]);
}

describe.concurrent('the topics and skills of the lessons', () => {
  test('are in the bank', async () => expect(await missingInBank(lessons)).toEqual([]));

  test('have at least 3 live questions for a practice step', async () => {
    const her = await newLearner();
    for (const { slug, topic, skills } of lessons) {
      const live = await her.live(topic);
      for (const skill of skills) expect(live.get(skill) ?? 0, `${slug}: ${skill}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('would be found missing if they were not', async () => {
    const { skills } = lessons[0];
    const { rows } = await owner.query<{ id: string }>(`select id from public.topics where id <> 'assumptions' limit 1`);
    const elsewhere = rows[0]!.id;
    const invented = [
      { slug: 'a', topic: 'invented-topic', skills: [] },
      { slug: 'b', topic: 'assumptions', skills: [...skills, 'invented-skill'] },
      { slug: 'c', topic: elsewhere, skills },
    ];
    expect(await missingInBank(invented)).toEqual([
      'a: no topic invented-topic', 'b: no skill invented-skill in assumptions', `c: no skill ${skills[0]} in ${elsewhere}`,
    ]);
  });
});

test('the topic names in the list of lessons are those of the bank', async () => {
  const { rows } = await owner.query<{ id: string; name: string }>('select id, name from public.topics where id = any($1)', [Object.keys(topicNames)]);
  expect(Object.fromEntries(rows.map(({ id, name }) => [id, name]))).toEqual(topicNames);
});
