import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';
import { AppError } from './errors.js';

// Dates stay as YYYY-MM-DD text. A JavaScript Date would shift them by time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

export interface Member {
  examDate: string;
  dailyMinutes: number;
}

export interface Db {
  ping(): Promise<void>;
  /**
   * Runs `fn` in one transaction as this user: everything is saved, or nothing is.
   * Refuses anyone who is not in learner.members, so no query can skip that check.
   */
  withUser<T>(userId: string, fn: (tx: pg.PoolClient, member: Member) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function createDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 10_000, // Neon Free sleeps, and waking takes a moment
  });
  pool.on('error', () => {}); // a dropped idle connection; the pool replaces it
  attachDatabasePool(pool);

  return {
    async ping() {
      await pool.query('select 1');
    },

    async withUser(userId, fn) {
      const tx = await pool.connect();
      let broken: Error | undefined;
      // The pool listens only while a connection is idle. Without this, a drop ends the process.
      const onDrop = (error: Error) => (broken = error);
      tx.on('error', onDrop);
      try {
        await tx.query('begin');
        // `true`: this transaction only, because pooled connections are shared.
        await tx.query(`select set_config('app.user_id', $1, true)`, [userId]);
        const { rows } = await tx.query<Member>(
          `select exam_date as "examDate", daily_minutes as "dailyMinutes"
             from learner.members where user_id = $1`,
          [userId],
        );
        if (!rows[0]) throw new AppError('not_member');
        const result = await fn(tx, rows[0]);
        if (broken) throw broken;
        // After a failed query that `fn` caught, Postgres answers COMMIT with ROLLBACK, not an error.
        const { command } = await tx.query('commit');
        if (command !== 'COMMIT') throw new Error('the transaction was rolled back');
        return result;
      } catch (error) {
        await tx.query('rollback').catch((e: Error) => (broken = e));
        throw error;
      } finally {
        tx.release(broken); // a connection that cannot roll back is thrown away
        tx.off('error', onDrop); // only now: release() has put the pool's own listener back
      }
    },

    close: () => pool.end(),
  };
}
