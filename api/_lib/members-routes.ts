import { Hono } from 'hono';
import { memberChange } from '../../shared/api.js';
import type { Services } from './app.js';
import { changeMember } from './members.js';
import { bodyOf, type Env } from './routes.js';

/** What she may change about herself. The rules for a file like this are in `routes.ts`. */
export function membersRoutes({ db }: Pick<Services, 'db'>) {
  const routes = new Hono<Env>();

  routes.patch('/me', async (c) => {
    const userId = c.get('userId');
    const change = await bodyOf(c, memberChange);
    await db.withUser(userId, (tx) => changeMember(tx, userId, change));
    return c.body(null, 204);
  });

  return routes;
}
