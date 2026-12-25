import { Hono } from 'hono';
import type { Services } from '../app.js';
import type { Env } from '../routes.js';
import { loadPath } from './bosses.js';

/** All topics in their order, with the boss of each. The rules for a file like this are in `../routes.ts`. */
export function pathRoutes({ db, clock }: Pick<Services, 'db' | 'clock'>) {
  const routes = new Hono<Env>();

  routes.get('/path', async (c) => {
    const userId = c.get('userId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => loadPath(tx, userId, now)));
  });

  return routes;
}
