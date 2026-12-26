import { expect, test, vi } from 'vitest';
import { createApp, type Services } from './app.js';
import { readConfig } from './config.js';
import type { Db } from './db.js';
import { AppError } from './errors.js';
import { firstPartyCookie, signInRoutes } from './sign-in.js';

const upstreamCookie =
  '__Secure-neon-auth.session_token=secret; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=None; Partitioned';

function setup(overrides: Partial<Services> = {}, upstream = vi.fn<typeof fetch>()) {
  const lines: string[] = [];
  const db: Db = {
    ping: async () => {},
    withUser: async () => {
      throw Object.assign(new Error('relation "learner.secret" does not exist'), { code: '42P01' });
    },
    close: async () => {},
  };
  const app = createApp({
    db,
    verifyToken: async (header) => {
      if (header !== 'Bearer good') throw new AppError('signed_out');
      return 'user-1';
    },
    signIn: signInRoutes('https://auth.test/neondb/auth', upstream),
    clock: () => new Date('2027-01-03T16:00:00Z'),
    log: (line) => lines.push(line),
    ...overrides,
  });
  return { app, lines, upstream };
}

const signIn = (origin?: string) => ({
  method: 'POST',
  headers: { host: 'app.test', 'content-type': 'application/json', ...(origin && { origin }) },
  body: JSON.stringify({ email: 'her@example.com', password: 'pass-word-1' }),
});

test('health needs no token; everything else does', async () => {
  const { app, lines } = setup();
  expect((await app.request('/api/health')).status).toBe(200);
  expect(JSON.parse(lines[0]!)).toMatchObject({ route: 'GET /api/health', status: 200 });
  for (const path of ['/api/me', '/api/topics', '/api/today', '/api/mistakes', `/api/sessions/${crypto.randomUUID()}`, '/api/unknown']) {
    const response = await app.request(path);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'signed_out', requestId: expect.any(String) });
  }
});

test('a database error reaches neither the reader nor the log in words', async () => {
  const { app, lines } = setup();
  const response = await app.request('/api/me', { headers: { authorization: 'Bearer good' } });
  const body = await response.text();
  expect(response.status).toBe(503);
  expect(JSON.parse(body).error).toBe('unavailable');
  expect(body + lines.join()).not.toContain('secret');
  expect(JSON.parse(lines[0]!)).toMatchObject({
    route: 'GET /api/me',
    status: 503,
    error: 'unavailable',
    cause: 'Error 42P01',
  });
});

test('a bad session request is refused before the database is used', async () => {
  const withUser = vi.fn<() => never>();
  const { app } = setup({ db: { ping: async () => {}, withUser, close: async () => {} } });
  const headers = { authorization: 'Bearer good' };
  const good = { id: crypto.randomUUID(), kind: 'practice', count: 10 };
  const bad = [
    undefined, '{', 'null', '[]', '{}',
    ...[
      { id: 'x' }, { id: undefined }, { kind: 'mock' }, { kind: 'diagnostic' }, { kind: 'boss' }, { kind: undefined },
      { count: 0 }, { count: 51 }, { count: 1.5 }, { count: '10' }, { count: undefined },
      ...[{ topic: 'logic' }, { skill: 'logic-x' }, { question: crypto.randomUUID() }].map((extra) => ({ kind: 'diagnostic', count: 40, ...extra })),
      ...[{ count: 9 }, { topic: undefined }, { skill: 'logic-x' }, { question: crypto.randomUUID() }]
        .map((change) => ({ kind: 'boss', topic: 'logic', ...change })),
      { topic: 1 }, { topic: '' }, { topic: 'a\0' }, { skill: null }, { question: crypto.randomUUID() }, { kind: 'review', question: 'x' },
    ].map((change) => JSON.stringify({ ...good, ...change })),
  ];
  for (const body of bad) {
    const response = await app.request('/api/sessions', { method: 'POST', headers, body });
    expect(response.status, body).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid', requestId: expect.any(String) });
  }
  const response = await app.request('/api/sessions/not-a-uuid', { headers });
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'not_found', requestId: expect.any(String) });
  expect(withUser).not.toHaveBeenCalled();
});

test('a bad answer or report is refused before the database is used', async () => {
  const withUser = vi.fn<() => never>();
  const { app } = setup({ db: { ping: async () => {}, withUser, close: async () => {} } });
  const send = (path: string, body?: string) =>
    app.request(`/api${path}`, { method: 'POST', headers: { authorization: 'Bearer good' }, body });
  const id = crypto.randomUUID();
  const answer = { id, questionId: id, chosen: 1, ms: 0 };
  const report = { id, questionId: id, version: 1, reason: 'other' };
  const bad: [string, object, object[]][] = [
    [`/sessions/${id}/answers`, answer, [
      { id: 'x' }, { id: undefined }, { questionId: 'x' }, { questionId: undefined },
      { chosen: 0 }, { chosen: 5 }, { chosen: 1.5 }, { chosen: '1' }, { chosen: null },
      { ms: -1 }, { ms: 3_600_001 }, { ms: 0.5 }, { ms: undefined },
    ]],
    ['/reports', report, [
      { id: 'x' }, { questionId: 'x' }, { version: 0 }, { version: 1.5 }, { version: 2 ** 31 }, { version: undefined },
      { reason: 'rude' }, { reason: undefined }, { note: 'a\0' }, { note: 'a'.repeat(1001) }, { note: 1 }, { note: null },
    ]],
  ];
  for (const [path, good, changes] of bad)
    for (const body of [undefined, '{', 'null', '[]', ...changes.map((change) => JSON.stringify({ ...good, ...change }))]) {
      const response = await send(path, body);
      expect(response.status, body).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid', requestId: expect.any(String) });
    }
  for (const path of ['/sessions/not-a-uuid/answers', '/sessions/not-a-uuid/finish'])
    expect((await send(path, JSON.stringify(answer))).status).toBe(404);
  expect(withUser).not.toHaveBeenCalled();
});

test('a bad mock request is refused before the database is used', async () => {
  const withUser = vi.fn<() => never>();
  const { app, lines } = setup({ db: { ping: async () => {}, withUser, close: async () => {} } });
  const send = (method: string, path: string, body?: string) =>
    app.request(`/api/mocks${path}`, { method, headers: { authorization: 'Bearer good' }, body });
  const id = crypto.randomUUID();
  const change = { questionId: id, chosen: 1, flagged: true, ms: 10, at: '2027-01-03T16:00:00.000Z' };
  const bad: [string, string, unknown[]][] = [
    ['POST', '', [{}, { id }, { id, count: 49 }, { id, count: 100 }, { id, count: 151 }, { id, count: '50' }, { id: 'x', count: 50 }, { count: 50 }]],
    ['PUT', `/${id}/draft`, [
      {}, { changes: {} }, { changes: [] }, { changes: Array(151).fill(change) }, change,
      ...[
        { questionId: 'x' }, { questionId: undefined }, { chosen: 0 }, { chosen: 5 }, { chosen: null }, { chosen: '1' }, { flagged: 1 },
        { flagged: null }, { ms: -1 }, { ms: 0.5 }, { ms: 2 ** 31 }, { ms: undefined }, { at: 'now' }, { at: 1 }, { at: undefined },
      ].map((wrong) => ({ changes: [change, { ...change, ...wrong }] })),
    ]],
  ];
  for (const [method, path, bodies] of bad)
    for (const body of [undefined, '{', 'null', '[]', ...bodies.map((one) => JSON.stringify(one))]) {
      const response = await send(method, path, body);
      expect(response.status, body).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid', requestId: expect.any(String) });
    }
  for (const [method, path] of [['GET', '/x'], ['PUT', '/x/draft'], ['POST', '/x/finish']] as const)
    expect((await send(method, path, method === 'GET' ? undefined : JSON.stringify({ changes: [change] }))).status).toBe(404);
  expect(withUser).not.toHaveBeenCalled();
  expect((await send('PUT', `/${id}/draft`, JSON.stringify({ changes: Array(150).fill(change) }))).status).toBe(204);
  expect(withUser).toHaveBeenCalledOnce();
  expect(lines.join()).not.toMatch(/chosen|flagged/);
});

test('a choice of minutes that is not 15, 30 or 45 is refused before the database is used', async () => {
  const withUser = vi.fn<() => never>();
  const { app } = setup({ db: { ping: async () => {}, withUser, close: async () => {} } });
  const send = (body?: string, token = 'good') =>
    app.request('/api/me', { method: 'PATCH', headers: { authorization: `Bearer ${token}` }, body });
  for (const body of [undefined, '{', 'null', '[]', '{}', ...[0, 20, '30', null, 30.5].map((dailyMinutes) => JSON.stringify({ dailyMinutes }))]) {
    const response = await send(body);
    expect(response.status, body).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid', requestId: expect.any(String) });
  }
  expect((await send('{"dailyMinutes":15}', 'bad')).status).toBe(401);
  expect(withUser).not.toHaveBeenCalled();
  for (const dailyMinutes of [15, 30, 45]) expect((await send(JSON.stringify({ dailyMinutes }))).status).toBe(204);
  expect(withUser).toHaveBeenCalledTimes(3);
});

test('a bad mistake request is refused before the database is used', async () => {
  const withUser = vi.fn<() => never>();
  const { app, lines } = setup({ db: { ping: async () => {}, withUser, close: async () => {} } });
  const send = (path: string, method = 'GET', body?: string) =>
    app.request(`/api/mistakes${path}`, { method, headers: { authorization: 'Bearer good' }, body });
  for (const query of ['reason=lazy', 'reason=', 'state=hidden', 'state=due', 'topic=', 'topic=a%00', 'reason=rushed&state=x'])
    expect((await send(`?${query}`)).status, query).toBe(400);
  const bad = [
    undefined, '{', 'null', '[]', '{}',
    ...[
      { reason: 'lazy' }, { reason: null }, { reason: '' }, { note: null }, { note: 1 }, { note: 'a\0' },
      { note: 'a'.repeat(1001) }, { reason: 'lazy', note: 'Good' }, { state: 'mastered' },
    ].map((body) => JSON.stringify(body)),
  ];
  for (const body of bad) expect((await send(`/${crypto.randomUUID()}`, 'PATCH', body)).status, body).toBe(400);
  expect((await send('/not-a-uuid')).status).toBe(404);
  expect((await send('/not-a-uuid', 'PATCH', '{"reason":"rushed"}')).status).toBe(404);
  expect(withUser).not.toHaveBeenCalled();
  expect(lines.join()).not.toMatch(/lazy|Good|hidden/); // never a note or a query
});

test('sign-in sets a first-party cookie and hides the session token', async () => {
  const { app, lines, upstream } = setup();
  upstream.mockResolvedValue(
    Response.json({ token: 'secret' }, { headers: { 'set-cookie': upstreamCookie } }),
  );
  const response = await app.request('/api/auth/sign-in/email', signIn('https://app.test'));
  expect(response.status).toBe(204);
  expect(await response.text()).toBe('');
  expect(response.headers.getSetCookie()).toEqual([
    '__Secure-neon-auth.session_token=secret; Max-Age=604800; Path=/; HttpOnly; Secure; SameSite=Lax',
  ]);
  expect(JSON.parse(lines[0]!).route).toBe('POST /api/auth/sign-in/email');
  expect(lines.join()).not.toMatch(/her@example|pass-word|secret/);
});

test('sign-in from another website is refused before Neon Auth is asked', async () => {
  const { app, upstream } = setup();
  for (const origin of ['https://evil.test', undefined]) {
    expect((await app.request('/api/auth/sign-in/email', signIn(origin))).status).toBe(400);
  }
  expect(upstream).not.toHaveBeenCalled();
});

test('a wrong password and too many tries are told apart', async () => {
  const { app, upstream } = setup();
  for (const [status, code] of [[401, 'wrong_login'], [429, 'too_many_tries'], [500, 'unavailable']] as const) {
    upstream.mockResolvedValueOnce(new Response('{}', { status }));
    const response = await app.request('/api/auth/sign-in/email', signIn('https://app.test'));
    expect(((await response.json()) as { error: string }).error).toBe(code);
  }
});

test('sign-up and other auth routes do not exist here', async () => {
  const { app, upstream } = setup();
  for (const path of ['sign-up/email', 'admin/list-users', 'token']) {
    const response = await app.request(`/api/auth/${path}`, signIn('https://app.test'));
    expect(response.status).toBeGreaterThanOrEqual(400);
  }
  expect(upstream).not.toHaveBeenCalled();
});

test('only sign-in cookies are passed on or accepted', async () => {
  const { app, upstream } = setup();
  upstream.mockResolvedValue(Response.json(null));
  const response = await app.request('/api/auth/get-session', {
    headers: { cookie: 'other=1; __Secure-neon-auth.session_token=abc' },
  });
  expect(await response.json()).toEqual({ token: null });
  const sent = new Headers(upstream.mock.calls[0]![1]!.headers);
  expect(sent.get('cookie')).toBe('__Secure-neon-auth.session_token=abc');
  expect(firstPartyCookie('tracker=1; Path=/')).toBeNull();
});

test('the API will not start as the database owner', () => {
  const env = {
    DATABASE_URL: 'postgresql://neondb_owner:hunter2@db.test/neondb',
    NEON_AUTH_BASE_URL: 'https://auth.test/neondb/auth',
    NEON_AUTH_JWKS_URL: 'https://auth.test/jwks',
  };
  expect(() => readConfig(env)).toThrow(/cse_app/);
  expect(() => readConfig(env)).not.toThrow(/hunter2/);
  expect(() => readConfig({ ...env, DATABASE_URL: env.DATABASE_URL.replace('neondb_owner', 'cse_app') })).not.toThrow();
});
