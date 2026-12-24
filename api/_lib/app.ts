import { Hono } from 'hono';
import { matchedRoutes } from 'hono/route';
import type { Me } from '../../shared/api.js';
import { daysBetween, manilaToday } from '../../shared/dates.js';
import type { Db } from './db.js';
import { AppError, statusOf } from './errors.js';
import type { VerifyToken } from './token.js';

export interface Services {
  db: Db;
  verifyToken: VerifyToken;
  signIn: Hono;
  log?: (line: string) => void;
}

type Env = { Variables: { requestId: string; userId: string } };

export function createApp({ db, verifyToken, signIn, log = console.log }: Services) {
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
    const body = await db.withUser(c.get('userId'), async (tx, member): Promise<Me> => {
      const { rows } = await tx.query<{ xp: number }>(
        'select coalesce(sum(xp), 0)::int as xp from learner.xp_events where user_id = $1',
        [c.get('userId')],
      );
      return {
        ...member,
        daysLeft: Math.max(0, daysBetween(manilaToday(), member.examDate)),
        xp: rows[0]?.xp ?? 0,
      };
    });
    return c.json(body);
  });

  return app;
}

function causeOf(error: Error): string {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
}
