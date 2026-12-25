import { TestBed } from '@angular/core/testing';
import type { NewAnswer } from '../../../shared/quiz';
import { Api } from './api';
import { Failure } from './failure';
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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

test('the notebook filters are sent on iOS 16 too, where URLSearchParams has no size', async () => {
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')!;
  Reflect.deleteProperty(URLSearchParams.prototype, 'size');
  try {
    const calls = fakeServer({
      '/api/auth/get-session': [() => json({ token: 't' })],
      '/api/mistakes': [() => json({})],
      '/api/mistakes?topic=logic&state=mastered': [() => json({})],
    });
    await TestBed.inject(Api).mistakes({ topic: 'logic', reason: undefined, state: 'mastered' });
    await TestBed.inject(Api).mistakes({ topic: undefined });
    expect(calls.slice(1)).toEqual(['/api/mistakes?topic=logic&state=mastered Bearer t', '/api/mistakes Bearer t']);
  } finally {
    Object.defineProperty(URLSearchParams.prototype, 'size', size);
  }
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

test('an answer is sent at once and after 1, 2 and 4 seconds, always with the same body', async () => {
  vi.useFakeTimers();
  const started = Date.now();
  const sent: { after: number; body: string }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return json({ token: 't' });
    sent.push({ after: Date.now() - started, body: init!.body as string });
    throw new TypeError('offline');
  });
  const answer: NewAnswer = { id: 'a', questionId: 'q', chosen: 2, ms: 5 };
  const failed = TestBed.inject(Api).answer('s', answer).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await failed).toMatchObject({ code: 'unavailable', noReply: true });
  expect(sent).toEqual([0, 1000, 3000, 7000].map((after) => ({ after, body: JSON.stringify(answer) })));
});

test('only "unavailable" is tried again', async () => {
  const calls = fakeServer({
    '/api/auth/get-session': [() => json({ token: 't' })],
    '/api/sessions/s/answers': [() => refused('question_withdrawn', 409)],
  });
  const answer: NewAnswer = { id: 'a', questionId: 'q', chosen: 2, ms: 5 };
  await expect(TestBed.inject(Api).answer('s', answer)).rejects.toMatchObject({ code: 'question_withdrawn' });
  expect(calls).toHaveLength(2);
});

test('a request ends after 20 seconds, and so does a reply that is cut off: both count as no reply', async () => {
  vi.useFakeTimers();
  const limits: number[] = [];
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((limit) => {
    limits.push(limit);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), limit);
    return controller.signal;
  });
  let replies = 0;
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    if (url === '/api/auth/get-session') return Promise.resolve(json({ token: 't' }));
    if (++replies === 2) return Promise.resolve(new Response('{"examDate": "20'));
    return new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted'))));
  });
  const failed = TestBed.inject(Api).me().catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(19_999);
  expect(replies).toBe(1);
  await vi.advanceTimersByTimeAsync(1_001);
  expect(replies).toBe(2);
  const failure = await failed;
  expect(failure).toBeInstanceOf(Failure);
  expect(failure).toMatchObject({ code: 'unavailable', noReply: true });
  expect(new Set(limits)).toEqual(new Set([20_000]));
});

test('a report gets an empty reply', async () => {
  fakeServer({
    '/api/auth/get-session': [() => json({ token: 't' })],
    '/api/reports': [() => new Response(null, { status: 204 })],
  });
  const report = { id: 'r', questionId: 'q', version: 1, reason: 'other' } as const;
  expect(await TestBed.inject(Api).report(report)).toBeUndefined();
});
