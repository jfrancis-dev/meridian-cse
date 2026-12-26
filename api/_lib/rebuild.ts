import type pg from 'pg';
import { replay, type ReviewEvent, type Schedule } from '../../shared/schedule.js';
import { earnedBy, xpFor, type XpKind } from '../../shared/xp.js';
import { scheduleOf } from './reviews.js';

export interface Rebuilt {
  /** `rebuilt` is null if no saved answer explains the mistake. Such a row is never changed. */
  differences: { questionId: string; saved: Schedule; rebuilt: Schedule | null }[];
  /** Missed questions that have no mistake. They are left alone. */
  missing: number;
}

/** Works out every review date again from the saved answers, and corrects the saved ones if `write` is set. */
export async function rebuildReviews(tx: pg.PoolClient, userId: string, write: boolean): Promise<Rebuilt> {
  const mistakes = await tx.query<Schedule & { questionId: string }>(
    `select m.question_id as "questionId", ${scheduleOf}
     from learner.mistakes m where m.user_id = $1 order by m.question_id for update`,
    [userId],
  );
  // A separate query, so it sees every answer that the locks have just waited for.
  const events = await eventsOf(tx, userId);

  const differences: Rebuilt['differences'] = [];
  for (const { questionId, ...saved } of mistakes.rows) {
    const rebuilt = replay(events.get(questionId) ?? []);
    if (!rebuilt || !same(saved, rebuilt)) differences.push({ questionId, saved, rebuilt });
  }
  const changes = differences.flatMap(({ questionId, rebuilt }) => (rebuilt ? [{ questionId, ...rebuilt }] : []));
  if (write && changes.length > 0)
    await tx.query(
      `update learner.mistakes m
       set state = c.state, streak = c.streak, due_on = c."dueOn", mastered_version = c."masteredVersion"
       from jsonb_to_recordset($2)
         as c("questionId" uuid, state text, streak smallint, "dueOn" date, "masteredVersion" int)
       where m.user_id = $1 and m.question_id = c."questionId"`,
      [userId, JSON.stringify(changes)],
    );

  const known = new Set(mistakes.rows.map((m) => m.questionId));
  const isMiss = (event: ReviewEvent) => event.kind === 'answer' && !event.correct;
  return { differences, missing: [...events].filter(([id, all]) => !known.has(id) && all.some(isMiss)).length };
}

export interface XpDifference {
  kind: XpKind;
  ref: string;
  /** The XP in the saved row. Null: the row is missing. */
  saved: number | null;
  /** What her answers earned. Null: nothing explains the row. */
  expected: number | null;
}

/** Compares the XP for her answers with the answers themselves. It never changes anything. */
export async function checkXp(tx: pg.PoolClient, userId: string): Promise<XpDifference[]> {
  /** By kind and reference. The difficulty is null if the question is hidden. */
  const earned = new Map<string, { kind: XpKind; ref: string; difficulty: number | null }>();
  for (const [questionId, events] of await eventsOf(tx, userId)) {
    const difficulties = new Map(events.map((event) => [event.version, event.difficulty]));
    replay(events, (event, before, after) => {
      for (const { kind, ref } of earnedBy({ ...event, questionId }, before, after)) {
        const key = `${kind} ${ref}`;
        // Only the first one pays.
        if (!earned.has(key)) earned.set(key, { kind, ref, difficulty: difficulties.get(event.version) ?? null });
      }
    });
  }

  const { rows } = await tx.query<{ kind: XpKind; ref: string; xp: number }>(
    `select kind, ref, xp from learner.xp_events
     where user_id = $1 and kind in ('correct', 'review', 'mastered') order by kind, ref`,
    [userId],
  );
  const differences: XpDifference[] = [];
  for (const { kind, ref, xp } of rows) {
    const found = earned.get(`${kind} ${ref}`);
    earned.delete(`${kind} ${ref}`);
    const possible = found ? (found.difficulty === null ? [1, 5] : [found.difficulty]).map((d) => xpFor(kind, d)) : [];
    if (!possible.includes(xp)) differences.push({ kind, ref, saved: xp, expected: possible[0] ?? null });
  }
  for (const { kind, ref, difficulty } of earned.values())
    differences.push({ kind, ref, saved: null, expected: xpFor(kind, difficulty ?? 1) });
  return differences;
}

type SavedEvent = ReviewEvent & { version: number | null; difficulty: number | null };

/**
 * Everything that happened to each question she answered, in order, by question id. With a `day` (in Manila) only for
 * the questions she answered on it.
 */
export async function eventsOf(tx: pg.PoolClient, userId: string, day?: string): Promise<Map<string, SavedEvent[]>> {
  const ofThatDay = `(select question_id from learner.attempts
    where user_id = $1 and (answered_at at time zone 'Asia/Manila')::date = $2)`;
  const { rows } = await tx.query<SavedEvent & { questionId: string }>(
    `select a.question_id as "questionId", a.answered_at as at, 'answer' as kind, a.correct, a.version, a.id::text,
         (v.snapshot->>'difficulty')::int as difficulty
       from learner.attempts a
       left join public.question_versions v on v.question_id = a.question_id and v.version = a.version
       where a.user_id = $1 and ($2::date is null or a.question_id in ${ofThatDay})
     union all select question_id, changed_at, kind, null, null, null, null
       from learner.mistake_changes where user_id = $1 and ($2::date is null or question_id in ${ofThatDay})
     order by at, id`,
    [userId, day ?? null],
  );
  const events = new Map<string, SavedEvent[]>();
  for (const event of rows) events.set(event.questionId, [...(events.get(event.questionId) ?? []), event]);
  return events;
}

const same = (a: Schedule, b: Schedule) =>
  a.state === b.state && a.streak === b.streak && a.dueOn === b.dueOn && a.masteredVersion === b.masteredVersion;
