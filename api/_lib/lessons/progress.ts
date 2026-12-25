import type pg from 'pg';
import type { LessonList, LessonPlace } from '../../../shared/lesson-progress.js';
import type { LessonSlug } from '../../../shared/lessons.js';
import { award } from '../xp.js';

export async function listProgress(tx: pg.PoolClient, userId: string): Promise<LessonList> {
  const { rows } = await tx.query<LessonList['lessons'][number]>(
    `select lesson_slug as slug, step, completed_at is not null as completed
     from learner.lesson_progress where user_id = $1 order by lesson_slug`,
    [userId],
  );
  return { lessons: rows };
}

/** Saves her place. Finishing pays once, and a repeat keeps the first time of finishing. */
export async function saveProgress(
  tx: pg.PoolClient,
  userId: string,
  slug: LessonSlug,
  { step, completed }: LessonPlace,
  now: Date,
): Promise<void> {
  await tx.query(
    `insert into learner.lesson_progress (user_id, lesson_slug, step, completed_at) values ($1, $2, $3, $4)
     on conflict (user_id, lesson_slug) do update
       set step = excluded.step, completed_at = coalesce(lesson_progress.completed_at, excluded.completed_at)`,
    [userId, slug, step, completed ? now : null],
  );
  if (completed) await award(tx, userId, 'lesson', slug, now);
}
