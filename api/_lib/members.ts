import type pg from 'pg';
import type { MemberChange } from '../../shared/api.js';

/** Saves how many minutes a day she wants to practise. The plan of today follows, because its size is worked out on every request. */
export async function changeMember(tx: pg.PoolClient, userId: string, { dailyMinutes }: MemberChange): Promise<void> {
  await tx.query('update learner.members set daily_minutes = $2 where user_id = $1', [userId, dailyMinutes]);
}
