import { Hono } from 'hono';
import { mistakeChange, mistakeFilter } from '../../shared/mistakes.js';
import type { Services } from './app.js';
import { changeMistake, listMistakes, loadMistake } from './mistakes.js';
import { bodyOf, idOf, parsed, type Env } from './routes.js';

/** The Mistake Notebook. The rules for a file like this are in `routes.ts`. */
export function mistakesRoutes({ db, clock }: Pick<Services, 'db' | 'clock'>) {
  const routes = new Hono<Env>();

  routes.get('/mistakes', async (c) => {
    const userId = c.get('userId');
    const filter = parsed(mistakeFilter, c.req.query());
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => listMistakes(tx, userId, filter, now)));
  });

  routes.get('/mistakes/:questionId', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'questionId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => loadMistake(tx, userId, id, now)));
  });

  routes.patch('/mistakes/:questionId', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'questionId');
    const change = await bodyOf(c, mistakeChange);
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => changeMistake(tx, userId, id, change, now)));
  });

  return routes;
}
