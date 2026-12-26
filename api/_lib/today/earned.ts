import type pg from 'pg';
import { examEve, needFor, newRuleFrom, type ChestNeed, type DayFacts } from '../../../shared/chest.js';
import { manilaToday } from '../../../shared/dates.js';
import { replay } from '../../../shared/schedule.js';
import { eventsOf } from '../rebuild.js';
import { dueReviews, syncWithBank } from '../reviews.js';
import { planOf } from '../today.js';

/** What the chest of today still needs, or null if she has earned it. Only what the rule of this day asks for is read. */
export async function chestNeed(tx: pg.PoolClient, userId: string, dailyMinutes: number, now: Date): Promise<ChestNeed | null> {
  const today = manilaToday(now);
  const nothing: DayFacts = { planDone: false, mock: false, due: 0, cleared: false, mixed: 0 };
  if (today < newRuleFrom) return needFor(today, { ...nothing, planDone: (await planOf(tx, userId, dailyMinutes, now)).left === 0 });
  if (today === examEve) return needFor(today, nothing);
  await syncWithBank(tx, userId, now);
  const facts = { ...nothing, ...(await dueAndMock(tx, userId, today)) };
  if (facts.due > 0 || facts.mock) return needFor(today, facts);
  const cleared = await clearedReviews(tx, userId, today);
  return needFor(today, { ...facts, cleared, mixed: cleared ? 0 : await mixedAnswers(tx, userId, today) });
}

/** A mock pays once, when it is graded, whatever the score. */
async function dueAndMock(tx: pg.PoolClient, userId: string, today: string): Promise<Pick<DayFacts, 'due' | 'mock'>> {
  const { rows } = await tx.query<Pick<DayFacts, 'due' | 'mock'>>(
    `select (select count(*)::int from ${dueReviews}) as due,
       exists (select 1 from learner.xp_events
         where user_id = $1 and kind = 'mock' and (earned_at at time zone 'Asia/Manila')::date = $2) as mock`,
    [userId, today],
  );
  return rows[0]!;
}

/** True if a review that was due has an answer of today. Right or wrong, because a wrong one also moves it to tomorrow. */
async function clearedReviews(tx: pg.PoolClient, userId: string, today: string): Promise<boolean> {
  let cleared = false;
  for (const events of (await eventsOf(tx, userId, today)).values())
    replay(events, ({ at }, before) => {
      if (manilaToday(at) === today && before?.dueOn && before.dueOn <= today) cleared = true;
    });
  return cleared;
}

/**
 * Her answers of today in mixed sessions. A session doesn't say if it is about one topic, so its questions do. A lesson,
 * a topic, a boss and a retry have only one.
 */
async function mixedAnswers(tx: pg.PoolClient, userId: string, today: string): Promise<number> {
  const { rows } = await tx.query<{ mixed: number }>(
    `select coalesce(sum(a.answers), 0)::int as mixed
       from (select session_id, count(*) as answers from learner.attempts
         where user_id = $1 and (answered_at at time zone 'Asia/Manila')::date = $2 group by session_id) a
       join learner.sessions x on x.id = a.session_id and x.user_id = $1 and x.kind in ('practice', 'diagnostic')
      where (select count(distinct q.topic_id) from jsonb_array_elements(x.items) i(item)
        join public.questions q on q.id = (i.item->>'question_id')::uuid) > 1`,
    [userId, today],
  );
  return rows[0]!.mixed;
}
