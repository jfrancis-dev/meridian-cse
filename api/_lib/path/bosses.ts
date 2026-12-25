import type pg from 'pg';
import { manilaToday } from '../../../shared/dates.js';
import { type LessonInfo, lessons } from '../../../shared/lessons.js';
import { bossHits, bossState, nextTopic, type PathReply, type PathTopic } from '../../../shared/path.js';
import type { TopicList } from '../../../shared/quiz.js';
import type { Bosses } from '../answers.js';
import { AppError } from '../errors.js';
import { listTopics } from '../topics.js';
import { award } from '../xp.js';

interface Try {
  id: string;
  topic: string;
  finishedAt: Date | null;
  answered: number;
  total: number;
}

interface TopicBoss {
  subtest: TopicList['topics'][number]['subtest'];
  topic: PathTopic;
  /** The id of her newest try. */
  newest: string | null;
}

export async function loadPath(tx: pg.PoolClient, userId: string, now: Date): Promise<PathReply> {
  const subtests: PathReply['subtests'] = [];
  for (const { subtest, topic } of await loadBosses(tx, userId, now)) {
    if (topic.live === 0 && topic.boss !== 'beaten') continue; // nothing to do there
    const known = subtests.find(({ id }) => id === subtest.id);
    if (known) known.topics.push(topic);
    else subtests.push({ ...subtest, topics: [topic] });
  }
  return { next: nextTopic(subtests.flatMap(({ topics }) => topics)), subtests };
}

/** Every topic of the bank with where she stands with its boss, in the bank's order. */
async function loadBosses(tx: pg.PoolClient, userId: string, now: Date): Promise<TopicBoss[]> {
  const { topics } = await listTopics(tx, userId);
  const { rows } = await tx.query<{ beaten: string[]; finished: string[] }>(
    `select array(select ref from learner.xp_events where user_id = $1 and kind = 'boss') as beaten,
       array(select lesson_slug from learner.lesson_progress where user_id = $1 and completed_at is not null) as finished`,
    [userId],
  );
  const { beaten, finished } = rows[0]!;
  const tries = await newestTries(tx, userId);
  return topics.map(({ id, name, subtest, live, attempts: answers }) => {
    const newest = tries.find(({ topic }) => topic === id);
    const about = lessons.filter((lesson: LessonInfo) => lesson.topic === id);
    const missing = about.some(({ slug }) => finished.includes(slug)) ? undefined : about[0];
    const boss = bossState({
      beaten: beaten.includes(id),
      newest: newest ? { finishedOn: newest.finishedAt && manilaToday(newest.finishedAt), answered: newest.answered } : null,
      today: manilaToday(now),
      live,
      answers,
      needsLesson: !!missing,
    });
    return {
      subtest,
      topic: {
        id, name, live, answers, boss,
        lesson: boss === 'closed' && missing ? { slug: missing.slug, title: missing.title } : null,
        open: boss === 'open' && newest ? { id: newest.id, answered: newest.answered, total: newest.total } : null,
      },
      newest: newest?.id ?? null,
    };
  });
}

/**
 * Her newest boss of each topic. A session doesn't name its topic, but all its questions have the same one: that of an
 * answer, or of the first question that is still live. Without either, there is nothing left of that boss.
 */
async function newestTries(tx: pg.PoolClient, userId: string): Promise<Try[]> {
  const { rows } = await tx.query<Try>(
    `select distinct on (t.topic) x.id, t.topic, x.finished_at as "finishedAt", a.answered, jsonb_array_length(x.items) as total
     from learner.sessions x
     cross join lateral (select count(*)::int as answered, min(topic_id) as topic
       from learner.attempts where session_id = x.id and user_id = $1) a
     cross join lateral (select coalesce(a.topic, (select v.snapshot->>'topic'
       from jsonb_array_elements(x.items) with ordinality i(item, place)
       join public.question_versions v
         on v.question_id = (i.item->>'question_id')::uuid and v.version = (i.item->>'version')::int
       order by i.place limit 1)) as topic) t
     where x.user_id = $1 and x.kind = 'boss' and t.topic is not null
     order by t.topic, x.started_at desc, x.id`,
    [userId],
  );
  return rows;
}

/** What the core asks about bosses. `app.ts` passes it on. */
export const bosses: Bosses = {
  async current(tx, userId, topic, now) {
    // One start at a time, whichever device sends it. The queries below see what the one before has saved.
    await tx.query('select 1 from learner.members where user_id = $1 for no key update', [userId]);
    const found = (await loadBosses(tx, userId, now)).find((one) => one.topic.id === topic);
    if (!found || found.topic.boss === 'none') throw new AppError('not_found');
    if (found.topic.boss === 'closed') throw new AppError('invalid');
    return found.topic.boss === 'ready' ? null : found.newest;
  },

  async end(tx, userId, sessionId) {
    const { rows } = await tx.query<{ id: string; name: string; correct: number; finishedAt: Date }>(
      `select t.id, t.name, count(*) filter (where a.correct)::int as correct, x.finished_at as "finishedAt"
       from learner.sessions x join learner.attempts a on a.session_id = x.id and a.user_id = $2
       join public.topics t on t.id = a.topic_id
       where x.id = $1 and x.user_id = $2 group by t.id, t.name, x.finished_at`,
      [sessionId, userId],
    );
    if (!rows[0]) return undefined; // no question could be answered
    const { id, name, correct, finishedAt } = rows[0];
    const won = correct >= bossHits;
    if (won) await award(tx, userId, 'boss', id, finishedAt);
    // Read again instead of using what `award` returns, so that a repeat gives the same reply.
    const paid = await tx.query<{ xp: number }>(
      `select xp from learner.xp_events where user_id = $1 and kind = 'boss' and ref = $2 and earned_at = $3`,
      [userId, id, finishedAt],
    );
    return { topic: { id, name }, won, xp: paid.rows[0]?.xp ?? 0 };
  },
};
