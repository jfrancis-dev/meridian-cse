import { Hono } from 'hono';
import type { Services } from '../app.js';
import { idOf, type Env } from '../routes.js';
import { loadChest, openChest, openTreat, type LoadReached } from './chest.js';

/**
 * The chest of the day, and the treats beside it. The rules for a file like this are in `../routes.ts`. `reached` tells
 * her level and streak. Without it, a treat that waits for one of them is never given.
 */
export function chestRoutes({ db, clock }: Pick<Services, 'db' | 'clock'>, reached?: LoadReached) {
  const routes = new Hono<Env>();

  routes.get('/chest', async (c) => {
    const userId = c.get('userId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx, { dailyMinutes }) => loadChest(tx, userId, dailyMinutes, now, reached)));
  });

  routes.post('/chest', async (c) => {
    const userId = c.get('userId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx, { dailyMinutes }) => openChest(tx, userId, dailyMinutes, now, reached)));
  });

  routes.post('/treats/:id', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const now = clock();
    return c.json(await db.withUser(userId, (tx, { dailyMinutes }) => openTreat(tx, userId, dailyMinutes, id, now, reached)));
  });

  return routes;
}
