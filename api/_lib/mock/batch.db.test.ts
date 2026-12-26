// The same answers, graded one by one and all at once, leave the same rows. Against the Neon development branch as cse_app.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { NewAnswer } from '../../../shared/quiz.js';
import { gradeAnswers, type Gradable } from '../answers.js';
import { createDb, type Db } from '../db.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Database tests run on the development branch only.');

const run = randomUUID().slice(0, 8);
const [single, batch] = [`test-${run}-batch-single`, `test-${run}-batch-all`] as const;
let db: Db;
const owner = new pg.Pool({ connectionString: OWNER_DATABASE_URL, max: 2 });

beforeAll(async () => {
  db = createDb(DATABASE_URL!);
  await owner.query('insert into learner.members (user_id) values ($1), ($2)', [single, batch]);
});
afterAll(async () => {
  for (const table of ['xp_events', 'mistake_changes', 'mistakes', 'attempts', 'sessions', 'members'])
    await owner.query(`delete from learner.${table} where user_id = any($1)`, [[single, batch]]);
  await owner.end();
  await db.close();
});

type Card = { state: 'learning' | 'mastered' | 'retired'; streak: number; due: string | null; mastered?: number; version?: number };
const learning = (streak: number, due: string): Card => ({ state: 'learning', streak, due });
const mastered: Card = { state: 'mastered', streak: 4, due: null, mastered: 1 };
/** One question for each case, on January 7. `needs` is what the question must be. */
const cases: { name: string; right: boolean; card?: Card; paid?: true; needs?: 'hard' | 'corrected' }[] = [
  { name: 'never missed, right', right: true },
  { name: 'never missed, wrong', right: false },
  { name: 'due, right, streak 0', right: true, card: learning(0, '2027-01-07') },
  { name: 'due, right, streak 3', right: true, card: learning(3, '2027-01-02') },
  { name: 'right too early', right: true, card: learning(1, '2027-01-08') },
  { name: 'learning, wrong', right: false, card: learning(2, '2027-01-07') },
  { name: 'mastered, wrong', right: false, card: mastered },
  { name: 'retired but live again, right', right: true, card: { state: 'retired', streak: 2, due: null } },
  { name: 'retired but live again, wrong', right: false, card: { state: 'retired', streak: 2, due: null } },
  { name: 'mastered before a correction', right: true, card: mastered, needs: 'corrected' },
  { name: 'a newer version than the card has', right: true, card: { ...learning(1, '2027-01-08'), version: 1 }, needs: 'corrected' },
  { name: 'paid before', right: true, paid: true },
  { name: 'hard', right: true, needs: 'hard' },
];

test('answers graded one by one and all at once leave the same rows', async () => {
  type Question = Gradable & { id: string };
  const { rows: bank } = await owner.query<Question>(
    `select * from (select q.id, q.version, q.topic_id as topic, q.skill_id as skill, q.difficulty, v.snapshot->'options' as options,
         row_number() over (partition by q.version > 1, q.difficulty >= 4 order by q.id) as place
       from public.questions q join public.question_versions v on v.question_id = q.id and v.version = q.version
       where q.status in ('checked', 'verified')) q where place <= 15`,
  );
  const chosen = cases.map((one) => {
    const fits = (q: Question) => (one.needs === 'corrected' ? q.version > 1 : q.version === 1 && q.difficulty >= 4 === (one.needs === 'hard'));
    return { ...one, question: bank.splice(bank.findIndex(fits), 1)[0]! };
  });
  const seeded = chosen.flatMap(({ card, question }) => (card ? [{ id: question.id, version: question.version, mastered: null, ...card }] : []));
  const session = { [single]: randomUUID(), [batch]: randomUUID() };
  for (const user of [single, batch]) {
    await owner.query(`insert into learner.sessions (id, user_id, kind, items) values ($1, $2, 'mock', '[]')`, [session[user], user]);
    await owner.query(
      `insert into learner.mistakes (user_id, question_id, version, snapshot, chosen, reason, note, state, streak, due_on,
         mastered_version, first_missed_at, last_missed_at)
       select $1, id, version, '{"stem": "Seeded"}', 1, 'rushed', 'Mine', state, streak, due, mastered, '2027-01-01', '2027-01-01'
       from jsonb_to_recordset($2) as c(id uuid, version int, state text, streak int, due date, mastered int)`,
      [user, JSON.stringify(seeded)],
    );
    await owner.query(`insert into learner.xp_events (user_id, kind, ref, xp, earned_at) values ($1, 'correct', $2, 10, '2027-01-01')`, [
      user, chosen.find(({ paid }) => paid)!.question.id,
    ]);
  }

  const now = new Date('2027-01-07T02:00:00.000Z');
  // Not in the order of their ids, and in capitals, as the API accepts them too.
  const answers = (): (NewAnswer & Gradable)[] => chosen.map(({ right, question: { id, ...question } }) => {
    const answer = question.options.findIndex((option) => option.correct) + 1;
    return { ...question, id: randomUUID(), questionId: id.toUpperCase(), chosen: right ? answer : (answer % 4) + 1, ms: 5000 };
  });
  for (const answer of answers()) await db.withUser(single, (tx) => gradeAnswers(tx, single, session[single]!, [answer], now));
  await db.withUser(batch, (tx) => gradeAnswers(tx, batch, session[batch]!, answers(), now));

  const rowsOf = async (user: string) => {
    const read = async (table: string, order: string) =>
      (await owner.query(`select * from learner.${table} where user_id = $1 order by ${order}`, [user])).rows
        .map(({ id: _id, user_id: _user, session_id: _session, ...row }) => row);
    return {
      attempts: await read('attempts', 'question_id'), mistakes: await read('mistakes', 'question_id'),
      changes: await read('mistake_changes', 'question_id'), xp: await read('xp_events', 'kind, ref'),
    };
  };
  const [one, all] = [await rowsOf(single), await rowsOf(batch)];
  expect(all).toEqual(one);

  // And they are the right ones: each case did what its name says.
  const cards = Object.fromEntries(chosen.map(({ name, question }) => {
    const card = all.mistakes.find((row) => row.question_id === question.id);
    return [name, card && [card.state, card.streak, card.due_on, card.version, card.times_missed, card.snapshot.stem === 'Seeded']];
  }));
  const corrected = chosen.filter(({ needs }) => needs === 'corrected').map(({ question }) => question.version);
  expect(cards).toEqual({
    'never missed, right': undefined,
    'never missed, wrong': ['learning', 0, '2027-01-08', 1, 1, false],
    'due, right, streak 0': ['learning', 1, '2027-01-10', 1, 1, true],
    'due, right, streak 3': ['mastered', 4, null, 1, 1, true],
    'right too early': ['learning', 1, '2027-01-08', 1, 1, true],
    'learning, wrong': ['learning', 0, '2027-01-08', 1, 2, false],
    'mastered, wrong': ['learning', 0, '2027-01-08', 1, 2, false],
    'retired but live again, right': ['learning', 3, '2027-01-21', 1, 1, true],
    'retired but live again, wrong': ['learning', 0, '2027-01-08', 1, 2, false],
    'mastered before a correction': ['mastered', 4, null, corrected[0], 1, true],
    'a newer version than the card has': ['learning', 1, '2027-01-08', corrected[1], 1, false],
    'paid before': undefined,
    hard: undefined,
  });
  expect(all.changes.map(({ kind }) => kind).sort()).toEqual(['corrected', 'restored', 'restored']);
  const paid = (kind: string) => all.xp.filter((row) => row.kind === kind).length;
  expect([paid('correct'), paid('review'), paid('mastered')]).toEqual([9, 4, 2]);
});
