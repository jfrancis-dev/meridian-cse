import { Hono, type Context } from 'hono';
import { matchedRoutes } from 'hono/route';
import { z } from 'zod';
import type { Me } from '../../shared/api.js';
import { daysBetween, manilaToday } from '../../shared/dates.js';
import { mistakeChange, mistakeFilter } from '../../shared/mistakes.js';
import { newAnswer, newReport, newSession } from '../../shared/quiz.js';
import { finishSession, saveAnswer } from './answers.js';
import type { Clock } from './clock.js';
import type { Db } from './db.js';
import { AppError, statusOf } from './errors.js';
import { changeMistake, listMistakes, loadMistake } from './mistakes.js';
import { saveReport } from './reports.js';
import { loadSession, startSession, type OnSkip } from './sessions.js';
import { loadToday } from './today.js';
import type { VerifyToken } from './token.js';
import { listTopics } from './topics.js';

export interface Services {
  db: Db;
  verifyToken: VerifyToken;
  signIn: Hono;
  /** Each request reads it once and passes the time on. */
  clock: Clock;
  log?: (line: string) => void;
}

type Env = { Variables: { requestId: string; userId: string } };

export function createApp({ db, verifyToken, signIn, clock, log = console.log }: Services) {
  const app = new Hono<Env>().basePath('/api');

  // One line per request. Never log answers, notes, tokens or email addresses.
  app.use(async (c, next) => {
    const started = performance.now();
    c.set('requestId', crypto.randomUUID());
    await next();
    const error = c.error;
    // The route's pattern, so no ids are logged. Middleware matches too, as method ALL.
    const route = matchedRoutes(c).find((r) => r.method !== 'ALL');
    log(
      JSON.stringify({
        requestId: c.get('requestId'),
        route: `${c.req.method} ${route?.path ?? 'unknown'}`,
        status: c.res.status,
        ms: Math.round(performance.now() - started),
        ...(error && { error: error instanceof AppError ? error.code : 'unavailable' }),
        // For an unexpected error, its type and database code but never its message.
        ...(error && !(error instanceof AppError) && { cause: causeOf(error) }),
      }),
    );
  });

  app.onError((error, c) => {
    const code = error instanceof AppError ? error.code : 'unavailable';
    return c.json({ error: code, requestId: c.get('requestId') }, statusOf[code]);
  });
  app.notFound((c) => c.json({ error: 'not_found', requestId: c.get('requestId') }, 404));

  app.get('/health', async (c) => {
    await db.ping();
    return c.json({ ok: true });
  });

  app.route('/auth', signIn);

  // Every route below needs a valid token.
  app.use(async (c, next) => {
    c.set('userId', await verifyToken(c.req.header('authorization')));
    c.header('cache-control', 'no-store');
    await next();
  });

  app.get('/me', async (c) => {
    const now = clock();
    const body = await db.withUser(c.get('userId'), async (tx, member): Promise<Me> => {
      const { rows } = await tx.query<{ xp: number }>(
        'select coalesce(sum(xp), 0)::int as xp from learner.xp_events where user_id = $1',
        [c.get('userId')],
      );
      return {
        ...member,
        daysLeft: Math.max(0, daysBetween(manilaToday(now), member.examDate)),
        xp: rows[0]?.xp ?? 0,
      };
    });
    return c.json(body);
  });

  const skipLog =
    (c: Context<Env>): OnSkip =>
    (question) =>
      log(JSON.stringify({ requestId: c.get('requestId'), skipped: 'format', ...question }));

  app.get('/topics', async (c) => {
    const userId = c.get('userId');
    return c.json(await db.withUser(userId, (tx) => listTopics(tx, userId)));
  });

  app.post('/sessions', async (c) => {
    const userId = c.get('userId');
    const wanted = await bodyOf(c, newSession);
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => startSession(tx, userId, wanted, now, skipLog(c))));
  });

  app.get('/sessions/:id', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    return c.json(await db.withUser(userId, (tx) => loadSession(tx, userId, id, skipLog(c))));
  });

  app.post('/sessions/:id/answers', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const answer = await bodyOf(c, newAnswer);
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => saveAnswer(tx, userId, id, answer, now)));
  });

  app.post('/sessions/:id/finish', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'id');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => finishSession(tx, userId, id, now)));
  });

  app.get('/today', async (c) => {
    const userId = c.get('userId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => loadToday(tx, userId, now)));
  });

  app.get('/mistakes', async (c) => {
    const userId = c.get('userId');
    const filter = parsed(mistakeFilter, c.req.query());
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => listMistakes(tx, userId, filter, now)));
  });

  app.get('/mistakes/:questionId', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'questionId');
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => loadMistake(tx, userId, id, now)));
  });

  app.patch('/mistakes/:questionId', async (c) => {
    const userId = c.get('userId');
    const id = idOf(c, 'questionId');
    const change = await bodyOf(c, mistakeChange);
    const now = clock();
    return c.json(await db.withUser(userId, (tx) => changeMistake(tx, userId, id, change, now)));
  });

  app.post('/reports', async (c) => {
    const userId = c.get('userId');
    const report = await bodyOf(c, newReport);
    const now = clock();
    await db.withUser(userId, (tx) => saveReport(tx, userId, report, now));
    return c.body(null, 204);
  });

  return app;
}

async function bodyOf<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  return parsed(schema, await c.req.json().catch(() => null));
}

function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new AppError('invalid');
  return result.data;
}

/** An id that cannot exist looks the same as one that does not. */
function idOf(c: Context, name: 'id' | 'questionId'): string {
  const id = z.uuid().safeParse(c.req.param(name));
  if (!id.success) throw new AppError('not_found');
  return id.data;
}

function causeOf(error: Error): string {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}
