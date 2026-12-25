import { Hono } from 'hono';
import type { Services } from '../app.js';
import type { Env } from '../routes.js';
import { loadProgress } from './progress.js';

/** Her numbers for each topic and skill. The rules for a file like this are in `../routes.ts`. */
export function progressRoutes({ db }: Pick<Services, 'db'>) {
  const routes = new Hono<Env>();

  routes.get('/progress', async (c) => {
    const userId = c.get('userId');
    return c.json(await db.withUser(userId, (tx) => loadProgress(tx, userId)));
  });

  return routes;
}
