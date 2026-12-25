import { Hono } from 'hono';
import { lessonPlace } from '../../../shared/lesson-progress.js';
import { lessons } from '../../../shared/lessons.js';
import type { Services } from '../app.js';
import { AppError } from '../errors.js';
import { bodyOf, type Env } from '../routes.js';
import { listProgress, saveProgress } from './progress.js';

/** Her place in each lesson. The rules for a file like this are in `../routes.ts`. */
export function lessonRoutes({ db, clock }: Pick<Services, 'db' | 'clock'>) {
  const routes = new Hono<Env>();

  routes.get('/lessons', async (c) => {
    const userId = c.get('userId');
    return c.json(await db.withUser(userId, (tx) => listProgress(tx, userId)));
  });

  routes.put('/lessons/:slug', async (c) => {
    const userId = c.get('userId');
    const lesson = lessons.find(({ slug }) => slug === c.req.param('slug'));
    if (!lesson) throw new AppError('not_found');
    const place = await bodyOf(c, lessonPlace);
    const now = clock();
    await db.withUser(userId, (tx) => saveProgress(tx, userId, lesson.slug, place, now));
    return c.body(null, 204);
  });

  return routes;
}
