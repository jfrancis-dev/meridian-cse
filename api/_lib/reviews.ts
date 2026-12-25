import type pg from 'pg';
import { manilaToday } from '../../shared/dates.js';
import { afterAnswer, afterBankChange, bankChange, type BankChange, type Schedule } from '../../shared/schedule.js';
import { practisable } from './topics.js';

/** The columns of `learner.mistakes m` that make up a schedule. */
export const scheduleOf = `m.state, m.streak, m.due_on as "dueOn", m.mastered_version as "masteredVersion"`;

/** Her mistakes that the app can ask again, due or not, to use after `from`: $1 is her id. */
export const askableMistakes = `learner.mistakes m, ${practisable} and m.user_id = $1 and q.id = m.question_id`;

/** The reviews she can do now, to use after `from`: $1 is her id and $2 today's date. */
export const dueReviews = `${askableMistakes} and m.due_on <= $2`;

/** The full copy that a mistake keeps. A version has everything but the kind of its passage or table. */
const fullCopy = `v.snapshot || jsonb_build_object('stimulus_kind', s.kind)`;
const versions = `public.question_versions v left join public.stimuli s on s.id = v.snapshot->>'stimulus'`;

export interface GradedAnswer {
  questionId: string;
  version: number;
  chosen: number;
  correct: boolean;
}

/**
 * Step 6 of "Answering" (SPEC section 3), in the transaction that saves the attempt. Returns her schedule before
 * and after the answer. A change in the bank that it finds first is already in `before`.
 */
export async function recordAnswer(
  tx: pg.PoolClient,
  userId: string,
  { questionId, version, chosen, correct }: GradedAnswer,
  now: Date,
): Promise<{ before: Schedule | null; after: Schedule | null }> {
  // The lock keeps two answers to one question, from two sessions, in order.
  const { rows } = await tx.query<Schedule & { version: number; liveVersion: number | null }>(
    `select ${scheduleOf}, m.version, q.version as "liveVersion"
     from learner.mistakes m left join public.questions q on q.id = m.question_id
     where m.user_id = $1 and m.question_id = $2 for update of m`,
    [userId, questionId],
  );
  const mistake = rows[0];
  let before: Schedule | null = mistake ?? null;
  if (mistake) {
    const kind = bankChange(mistake, mistake.liveVersion);
    if (kind) {
      before = afterBankChange(mistake, kind, manilaToday(now));
      await saveChanges(tx, userId, [{ questionId, kind, after: before }], now);
    }
  }
  const after = afterAnswer(before, { correct, version }, manilaToday(now));
  if (!after) return { before, after };
  const schedule = [after.state, after.streak, after.dueOn, after.masteredVersion];

  if (!correct) {
    // Two first misses at once: the second waits here for the first, then counts on.
    await tx.query(
      `insert into learner.mistakes as m (user_id, question_id, version, snapshot, chosen,
         state, streak, due_on, mastered_version, first_missed_at, last_missed_at)
       select $1, v.question_id, v.version, ${fullCopy}, $4, $5, $6, $7, $8, $9, $9
       from ${versions} where v.question_id = $2 and v.version = $3
       on conflict (user_id, question_id) do update set
         version = excluded.version, snapshot = excluded.snapshot, chosen = excluded.chosen,
         state = excluded.state, streak = excluded.streak, due_on = excluded.due_on,
         mastered_version = excluded.mastered_version, last_missed_at = excluded.last_missed_at,
         times_missed = m.times_missed + 1`,
      [userId, questionId, version, chosen, ...schedule, now],
    );
  } else if (after !== before || version > mistake!.version) {
    // Text, version and choice change together, and never back to an older version.
    await tx.query(
      `update learner.mistakes m set state = $5, streak = $6, due_on = $7, mastered_version = $8,
         version = greatest(m.version, $3),
         chosen = case when $3 > m.version then $4 else m.chosen end,
         snapshot = case when $3 > m.version
           then (select ${fullCopy} from ${versions} where v.question_id = $2 and v.version = $3)
           else m.snapshot end
       where m.user_id = $1 and m.question_id = $2`,
      [userId, questionId, version, chosen, ...schedule],
    );
  }
  return { before, after };
}

/**
 * Nothing tells the app when the question bank changes, so it compares before it shows her mistakes:
 * hidden, live again, or corrected after she mastered it.
 */
export async function syncWithBank(tx: pg.PoolClient, userId: string, now: Date): Promise<void> {
  // The conditions of `bankChange`, so that only these rows are locked. Always in the same order.
  const { rows } = await tx.query<Schedule & { questionId: string; liveVersion: number | null }>(
    `select ${scheduleOf}, m.question_id as "questionId", q.version as "liveVersion"
     from learner.mistakes m left join public.questions q on q.id = m.question_id
     where m.user_id = $1 and (m.state = 'learning' and q.id is null or m.state = 'retired' and q.id is not null
       or m.state = 'mastered' and q.version > coalesce(m.mastered_version, 0))
     order by m.question_id for update of m`,
    [userId],
  );
  const changes = rows.flatMap(({ questionId, liveVersion, ...before }) => {
    const kind = bankChange(before, liveVersion);
    return kind ? [{ questionId, kind, after: afterBankChange(before, kind, manilaToday(now)) }] : [];
  });
  if (changes.length > 0) await saveChanges(tx, userId, changes, now);
}

/** Saves the new schedules, and the changes themselves so that the schedule can be rebuilt. */
async function saveChanges(
  tx: pg.PoolClient,
  userId: string,
  changes: { questionId: string; kind: BankChange; after: Schedule }[],
  now: Date,
): Promise<void> {
  await tx.query(
    `with changes as (select * from jsonb_to_recordset($2)
         as c("questionId" uuid, kind text, state text, streak smallint, "dueOn" date)),
       saved as (insert into learner.mistake_changes (user_id, question_id, kind, changed_at)
         select $1, "questionId", kind, $3 from changes)
     update learner.mistakes m set state = c.state, streak = c.streak, due_on = c."dueOn"
     from changes c where m.user_id = $1 and m.question_id = c."questionId"`,
    [userId, JSON.stringify(changes.map(({ questionId, kind, after }) => ({ questionId, kind, ...after }))), now],
  );
}
