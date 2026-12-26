import { Hono, type Context } from 'hono';
import { draftChanges, newMock } from '../../../shared/mock.js';
import type { Services } from '../app.js';
import { bodyOf, idOf, type Env } from '../routes.js';
import type { OnSkip } from '../sessions.js';
import { finishMock, listMocks, loadAnswers, loadMock, saveDraft, startMock } from './mock.js';

/**
 * Mock exams (SPEC section 13). No reply says anything about right or wrong before the end. The rules for a file like
 * this are in `../routes.ts`.
 */
export function mockRoutes({ db, clock }: Pick<Services, 'db' | 'clock'>, skipLog: (c: Context<Env>) => OnSkip) {
  const routes = new Hono<Env>();

  routes.get('/mocks', async (c) => {
    const userId = c.get('userId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => listMocks(tx, userId, now)));
  });

  routes.post('/mocks', async (c) => {
    const userId = c.get('userId');
    const wanted = await bodyOf(c, newMock);
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => startMock(tx, userId, wanted, now, skipLog(c))));
  });

  routes.get('/mocks/:id', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => loadMock(tx, userId, id, now, skipLog(c))));
  });

  routes.put('/mocks/:id/draft', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const { changes } = await bodyOf(c, draftChanges);
    const now = clock();
    await db.withUser(userId, (tx) => saveDraft(tx, userId, id, changes, now));
    return c.body(null, 204);
  });

  routes.post('/mocks/:id/finish', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => finishMock(tx, userId, id, now)));
  });

  routes.get('/mocks/:id/answers', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    return c.json(await db.withUser(userId, (tx) => loadAnswers(tx, userId, id, skipLog(c))));
  });

  return routes;
}
