import type pg from 'pg';
import { replay, type ReviewEvent, type Schedule } from '../../shared/schedule.js';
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
  const { rows } = await tx.query<ReviewEvent & { questionId: string }>(
    `select question_id as "questionId", answered_at as at, 'answer' as kind, correct, version, id::text
       from learner.attempts where user_id = $1
     union all select question_id, changed_at, kind, null, null, null
       from learner.mistake_changes where user_id = $1
     order by at, id`,
    [userId],
  );
  const events = new Map<string, ReviewEvent[]>();
  for (const event of rows) events.set(event.questionId, [...(events.get(event.questionId) ?? []), event]);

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
  const missed = new Set(rows.flatMap((e) => (e.kind === 'answer' && !e.correct ? [e.questionId] : [])));
  return { differences, missing: [...missed].filter((id) => !known.has(id)).length };
}

const same = (a: Schedule, b: Schedule) =>
  a.state === b.state && a.streak === b.streak && a.dueOn === b.dueOn && a.masteredVersion === b.masteredVersion;
