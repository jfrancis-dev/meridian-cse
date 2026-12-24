import type pg from 'pg';
import type { NewReport } from '../../shared/quiz.js';
import { AppError } from './errors.js';

/** Saves a problem report once. She can report only what one of her sessions showed her. */
export async function saveReport(tx: pg.PoolClient, userId: string, report: NewReport, now: Date): Promise<void> {
  const { id, questionId, version, reason, note } = report;
  const { rowCount } = await tx.query(
    `select 1 from learner.sessions x, jsonb_array_elements(x.items) i
     where x.user_id = $1 and (i->>'question_id')::uuid = $2 and (i->>'version')::int = $3 limit 1`,
    [userId, questionId, version],
  );
  if (rowCount === 0) throw new AppError('not_found');
  await tx.query(
    `insert into learner.reports (id, user_id, question_id, version, reason, note, created_at)
     values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing`,
    [id, userId, questionId, version, reason, note || null, now],
  );
}
