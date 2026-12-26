import type pg from 'pg';
import { enoughAnswers, nextTopic, recentAnswers, type Counted, type Progress, type TopicProgress } from '../../../shared/progress.js';
import { practisable } from '../topics.js';

/** Her answers in one topic (`skill` is null) or in one skill (`topic` is null). */
interface Answers {
  topic: string | null;
  skill: string | null;
  answers: number;
  missed: boolean;
  /** These three are about the newest ones only. */
  of: number;
  right: number;
  ms: number;
}

interface BankTopic {
  id: string;
  name: string;
  live: number;
  subtest: { id: string; name: string };
  skills: { id: string; name: string; live: number }[];
}

/**
 * Every answer of hers counts, under the topic and skill saved with it, also if the question has been withdrawn. A topic
 * and a skill each have newest answers of their own, so the skills don't add up to their topic.
 */
export async function loadProgress(tx: pg.PoolClient, userId: string): Promise<Progress> {
  const { rows: counts } = await tx.query<Answers>(
    `with hers as materialized (
       select topic_id, skill_id, correct, ms,
         row_number() over (partition by topic_id order by answered_at desc, id desc) as in_topic,
         row_number() over (partition by skill_id order by answered_at desc, id desc) as in_skill
       from learner.attempts where user_id = $1),
     placed as (
       select topic_id as topic, null as skill, correct, ms, in_topic as place from hers
       union all
       select null, skill_id, correct, ms, in_skill from hers)
     select topic, skill, count(*)::int as answers, bool_or(not correct) as missed,
       count(*) filter (where place <= $2)::int as "of",
       count(*) filter (where place <= $2 and correct)::int as "right",
       percentile_cont(0.5) within group (order by ms) filter (where place <= $2) as ms
     from placed group by topic, skill`,
    [userId, recentAnswers],
  );
  // In the bank's order, which also decides a tie in `nextTopic`.
  const { rows: bank } = await tx.query<BankTopic>(
    `with live as materialized (
       select q.topic_id, q.skill_id, count(*)::int as live from ${practisable} group by q.topic_id, q.skill_id)
     select t.id, t.name, jsonb_build_object('id', b.id, 'name', b.name) as subtest,
       (select coalesce(sum(live), 0)::int from live where topic_id = t.id) as live,
       (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
            'live', (select coalesce(sum(live), 0) from live where skill_id = k.id)) order by k.name, k.id), '[]')
          from public.skills k where k.topic_id = t.id) as skills
     from public.topics t join public.subtests b on b.id = t.subtest_id
     order by t.sort, t.id`,
  );

  const byTopic = new Map(counts.map((row) => [row.topic, row]));
  const bySkill = new Map(counts.map((row) => [row.skill, row]));
  const subtests = new Map<string, Progress['subtests'][number]>();
  const topics: TopicProgress[] = [];
  for (const { subtest, skills, live, ...topic } of bank) {
    const hers = byTopic.get(topic.id);
    if (live === 0 && !hers) continue;
    const shown: TopicProgress = {
      ...counted(topic, hers),
      live,
      missed: hers?.missed ?? false,
      skills: skills.filter((skill) => skill.live > 0 || bySkill.has(skill.id)).map((skill) => counted(skill, bySkill.get(skill.id))),
    };
    topics.push(shown);
    const group = subtests.get(subtest.id) ?? { ...subtest, topics: [] };
    group.topics.push(shown);
    subtests.set(subtest.id, group);
  }
  return {
    answers: counts.reduce((sum, row) => sum + (row.topic === null ? 0 : row.answers), 0),
    next: nextTopic(topics),
    subtests: [...subtests.values()],
  };
}

function counted({ id, name }: { id: string; name: string }, hers?: Answers): Counted {
  const enough = hers && hers.answers >= enoughAnswers;
  return {
    id,
    name,
    answers: hers?.answers ?? 0,
    lately: enough ? { of: hers.of, right: hers.right, seconds: Math.round(hers.ms / 1000) } : null,
  };
}
