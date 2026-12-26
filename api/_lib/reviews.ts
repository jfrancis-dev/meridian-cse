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

/** What a batch of answers does to her mistakes, as rows `a`: $2 is a list of them. */
const savedAnswers = `jsonb_to_recordset($2) as a("questionId" uuid, version int, chosen smallint,
  state text, streak smallint, "dueOn" date, "masteredVersion" int)`;

/**
 * Step 6 of "Answering" (SPEC section 3), in the transaction that saves the attempts. Returns her schedule before
 * and after each answer, in the order given. A change in the bank that it finds first is already in `before`.
 * The questions are all different, so no answer here affects another one. The rules run once for each answer, and
 * only the reading and writing is joined.
 */
export async function recordAnswers(
  tx: pg.PoolClient,
  userId: string,
  answers: GradedAnswer[],
  now: Date,
): Promise<{ before: Schedule | null; after: Schedule | null }[]> {
  // The lock keeps two answers to one question, from two sessions, in order. Several in the order of `syncWithBank`.
  const { rows } = await tx.query<Schedule & { questionId: string; version: number; liveVersion: number | null }>(
    `select ${scheduleOf}, m.question_id as "questionId", m.version, q.version as "liveVersion"
     from learner.mistakes m left join public.questions q on q.id = m.question_id
     where m.user_id = $1 and m.question_id = any($2) order by m.question_id for update of m`,
    [userId, answers.map(({ questionId }) => questionId)],
  );
  const mistakes = new Map(
    rows.map(({ questionId, version, liveVersion, ...schedule }) => [questionId, { version, liveVersion, schedule }]),
  );
  const today = manilaToday(now);
  const changes: Parameters<typeof saveChanges>[2] = [];
  const recorded = answers.map(({ questionId, version, chosen, correct }) => {
    const mistake = mistakes.get(questionId.toLowerCase()); // the API accepts a UUID in capitals too
    let before: Schedule | null = mistake?.schedule ?? null;
    const kind = mistake && bankChange(mistake.schedule, mistake.liveVersion);
    if (mistake && kind) {
      before = afterBankChange(mistake.schedule, kind, today);
      changes.push({ questionId, kind, after: before });
    }
    const after = afterAnswer(before, { correct, version }, today);
    const moves = mistake !== undefined && (after !== before || version > mistake.version);
    return { before, after, correct, moves, row: { questionId, version, chosen, ...after } };
  });
  if (changes.length > 0) await saveChanges(tx, userId, changes, now);

  const misses = recorded.filter(({ correct }) => !correct);
  if (misses.length > 0) {
    // Two first misses at once: the second waits here for the first, then counts on.
    await tx.query(
      `insert into learner.mistakes as m (user_id, question_id, version, snapshot, chosen,
         state, streak, due_on, mastered_version, first_missed_at, last_missed_at)
       select $1, v.question_id, v.version, ${fullCopy}, a.chosen, a.state, a.streak, a."dueOn", a."masteredVersion", $3, $3
       from ${versions} join ${savedAnswers} on v.question_id = a."questionId" and v.version = a.version
       order by v.question_id
       on conflict (user_id, question_id) do update set
         version = excluded.version, snapshot = excluded.snapshot, chosen = excluded.chosen,
         state = excluded.state, streak = excluded.streak, due_on = excluded.due_on,
         mastered_version = excluded.mastered_version, last_missed_at = excluded.last_missed_at,
         times_missed = m.times_missed + 1`,
      [userId, JSON.stringify(misses.map(({ row }) => row)), now],
    );
  }
  const right = recorded.filter(({ correct, moves }) => correct && moves);
  if (right.length > 0) {
    // Text, version and choice change together, and never back to an older version.
    await tx.query(
      `update learner.mistakes m set state = a.state, streak = a.streak, due_on = a."dueOn", mastered_version = a."masteredVersion",
         version = greatest(m.version, a.version),
         chosen = case when a.version > m.version then a.chosen else m.chosen end,
         snapshot = case when a.version > m.version
           then (select ${fullCopy} from ${versions} where v.question_id = a."questionId" and v.version = a.version)
           else m.snapshot end
       from ${savedAnswers} where m.user_id = $1 and m.question_id = a."questionId"`,
      [userId, JSON.stringify(right.map(({ row }) => row))],
    );
  }
  return recorded;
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
