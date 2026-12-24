import { Hono, type Context } from 'hono';
import { signInBody } from '../../shared/api.js';
import { AppError } from './errors.js';

/**
 * Sign-in on the app's own domain (SPEC section 5).
 *
 * Neon Auth sets a third-party cookie, which Safari on iPhone can block. These three routes pass
 * requests on to Neon Auth and set the same cookie as a first-party one. Only these three exist,
 * so nobody can reach sign-up or the admin routes through this domain.
 */
export function signInRoutes(authBaseUrl: string, fetchAuth: typeof fetch = fetch) {
  const authOrigin = new URL(authBaseUrl).origin;

  async function forward(c: Context, method: 'GET' | 'POST', path: string, body?: unknown) {
    const headers = new Headers({ origin: authOrigin, accept: 'application/json' });
    const cookie = authCookies(c.req.header('cookie'));
    if (cookie) headers.set('cookie', cookie);
    if (method === 'POST') headers.set('content-type', 'application/json');

    const response = await fetchAuth(`${authBaseUrl.replace(/\/$/, '')}/${path}`, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    for (const line of response.headers.getSetCookie()) {
      const own = firstPartyCookie(line);
      if (own) c.header('set-cookie', own, { append: true });
    }
    return response;
  }

  return new Hono()
    .use(async (c, next) => {
      c.header('cache-control', 'no-store');
      if (c.req.method !== 'GET' && !isSameSite(c)) throw new AppError('invalid');
      await next();
    })
    .post('/sign-in/email', async (c) => {
      const body = signInBody.safeParse(await c.req.json().catch(() => null));
      if (!body.success) throw new AppError('invalid');
      const response = await forward(c, 'POST', 'sign-in/email', body.data);
      if (response.status === 401) throw new AppError('wrong_login');
      if (response.status === 429) throw new AppError('too_many_tries');
      if (!response.ok) throw new Error(`auth ${response.status}`);
      // Neon Auth's reply holds the long-lived session token. Keep it out of reach of scripts:
      // the browser needs only the HttpOnly cookie.
      return c.body(null, 204);
    })
    .get('/get-session', async (c) => {
      const response = await forward(c, 'GET', 'get-session');
      if (!response.ok && response.status !== 401) throw new Error(`auth ${response.status}`);
      return c.json({ token: response.headers.get('set-auth-jwt') });
    })
    .post('/sign-out', async (c) => {
      const response = await forward(c, 'POST', 'sign-out');
      if (!response.ok && response.status !== 401) throw new Error(`auth ${response.status}`);
      return c.body(null, 204);
    });
}

const cookiePrefix = '__Secure-neon-auth.';

/** Only the sign-in cookies go to Neon Auth. */
function authCookies(header: string | undefined): string {
  return (header ?? '')
    .split(/;\s*/)
    .filter((pair) => pair.startsWith(cookiePrefix))
    .join('; ');
}

/** Neon sends `SameSite=None; Partitioned`. On our own domain, `Lax` is safer and Safari keeps it. */
export function firstPartyCookie(line: string): string | null {
  if (!line.startsWith(cookiePrefix)) return null;
  const kept = line.split(/;\s*/).filter((part) => !/^(samesite|domain|partitioned)\b/i.test(part));
  return [...kept, 'SameSite=Lax'].join('; ');
}

/** Stops other websites from signing her in or out. */
function isSameSite(c: Context): boolean {
  const origin = c.req.header('origin');
  const host = c.req.header('x-forwarded-host') ?? c.req.header('host');
  return !!origin && URL.canParse(origin) && new URL(origin).host === host;
}
