import { TestBed } from '@angular/core/testing';
import { Api } from './api';
import { Session } from './session';

const me = { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 };
const json = (body: unknown, status = 200) => Response.json(body, { status });
const refused = (error: string, status: number) => json({ error, requestId: 'r-1' }, status);

/** Answers each address from its own list, and repeats the last answer. */
function fakeServer(answers: Record<string, (() => Response)[]>) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push(`${url} ${new Headers(init?.headers).get('authorization') ?? ''}`.trim());
    const list = answers[url]!;
    return (list.length > 1 ? list.shift()! : list[0]!)();
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

test('a refused token is refreshed once, then the request is sent again', async () => {
  const calls = fakeServer({
    '/api/auth/get-session': [() => json({ token: 'old' }), () => json({ token: 'new' })],
    '/api/me': [() => refused('signed_out', 401), () => json(me)],
  });
  expect(await TestBed.inject(Api).me()).toEqual(me);
  expect(calls).toEqual([
    '/api/auth/get-session',
    '/api/me Bearer old',
    '/api/auth/get-session',
    '/api/me Bearer new',
  ]);
});

test('a token that is refused twice shows sign-in', async () => {
  const calls = fakeServer({
    '/api/auth/get-session': [() => json({ token: 't' })],
    '/api/me': [() => refused('signed_out', 401)],
  });
  const session = TestBed.inject(Session);
  await session.load();
  expect(session.state()).toEqual({ status: 'signed-out' });
  expect(calls.filter((c) => c.startsWith('/api/me')).length).toBe(2);
});

test('a sleeping database gets one more try, and then shows the request id', async () => {
  fakeServer({
    '/api/auth/get-session': [() => json({ token: 't' })],
    '/api/me': [() => refused('unavailable', 503), () => json(me), () => refused('unavailable', 503)],
  });
  const session = TestBed.inject(Session);
  await session.load();
  expect(session.state()).toEqual({ status: 'ready', me });
  await session.load();
  expect(session.state()).toEqual({ status: 'failed', requestId: 'r-1' });
});

test('a person who is not a member is told so', async () => {
  fakeServer({
    '/api/auth/get-session': [() => json({ token: 't' })],
    '/api/me': [() => refused('not_member', 403)],
  });
  const session = TestBed.inject(Session);
  await session.load();
  expect(session.state()).toEqual({ status: 'not-member' });
});
