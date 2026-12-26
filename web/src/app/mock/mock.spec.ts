// The screens of the mock exam: its clock, how changes are kept and sent, each view, and the end. The server is a small copy
// with the real rules and a clock of its own, which the phone's clock can't change.
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { DraftChanges, MockList, MockResult } from '../../../../shared/mock';
import { graceMs, merge, type DraftEntry } from '../../../../shared/mock-rules';
import type { PublicQuestion } from '../../../../shared/question';
import { routes } from '../app.routes';
import { Moments, type Moment } from '../moments';
import { Session } from '../session';
import { mockEntry } from './entry';
import { Saver } from './saver';

const question = (n: number): PublicQuestion => ({
  id: `q-${n}`, version: 1, topic: 'logic', skill: 'x', stem: `Stem ${n}`, stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const began = Date.parse('2027-01-05T02:00:00.000Z');
const minute = 60_000;
const day = 24 * 60 * minute;
const refusal = (error: string, status: number) => Response.json({ error, requestId: 'r-1' }, { status });

let server: {
  /** What the server's clock is ahead of the start of the test. */
  shift: number;
  /** Null: this phone has a connection. */
  offline: boolean;
  questions: PublicQuestion[];
  draft: Record<string, DraftEntry>;
  result: MockResult | null;
  graded: MockResult;
  list: Partial<MockList>;
  /** Runs before the reply to such a request, such as `PUT`. It may give another reply. */
  before: Partial<Record<'GET' | 'PUT' | 'finish' | 'start' | 'list', () => Promise<Response | void> | Response | void>>;
};
let sent: { what: string; after: number; body: DraftChanges['changes'] }[];
let started = 0;
let moments: Moment['kind'][];
const serverTime = () => new Date(began + server.shift + performance.now() - started);
const deadline = new Date(began + 63 * minute);
const of = (what: string) => sent.filter((one) => one.what === what);

/** A new page: nothing is left but the browser's storage. */
function loadApp() {
  TestBed.resetTestingModule();
  harness = null;
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding()), ...mockEntry] });
  TestBed.inject(Moments).listen(({ kind }) => moments.push(kind));
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(began);
  started = performance.now();
  [sent, moments] = [[], []];
  server = {
    shift: 0, offline: false, questions: [1, 2, 3].map(question), draft: {}, result: null,
    graded: { answered: 2, correct: 1, total: 3, xp: 110, subtests: [{ id: 's-1', name: 'Verbal Ability', correct: 1, total: 2 }, { id: 's-2', name: 'Numerical Ability', correct: 0, total: 1 }], minutes: { used: 58, of: 63 } }, list: {}, before: {},
  };
  loadApp();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (server.offline) throw new TypeError('offline');
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    if (!url.startsWith('/api/mocks')) return Response.json({ lessons: [], topics: [] });
    const method = init?.method ?? 'GET';
    const what = url.endsWith('/finish') ? 'finish' : url === '/api/mocks' ? (method === 'POST' ? 'start' : 'list') : (method as 'GET' | 'PUT');
    const body = init?.body ? JSON.parse(init.body as string) : null;
    sent.push({ what, after: performance.now() - started, body: body?.changes ?? body });
    const now = serverTime(); // as in the API, at the start of the request
    const other = await server.before[what]?.();
    if (other) return other;
    if (what === 'list') return Response.json({ now, open: null, last: null, older: [], full: false, ...server.list });
    if (what === 'PUT') {
      if (server.result || now.getTime() > deadline.getTime() + graceMs) return refusal('session_finished', 409);
      for (const { questionId, ...change } of (body as DraftChanges).changes) server.draft[questionId] = merge(server.draft[questionId], change, now);
      return new Response(null, { status: 204 });
    }
    if (what === 'finish') return Response.json((server.result ??= server.graded));
    const open = !server.result;
    return Response.json({ id: 'm-1', now, deadline, questions: open ? server.questions : [], draft: open ? server.draft : {}, result: server.result });
  });
});
afterEach(() => {
  TestBed.resetTestingModule(); // or its timers go on in the next test
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
/** A test has one, also when it opens several screens. */
let harness: RouterTestingHarness | null;
async function open(url = '/mock/m-1') {
  const opening = harness ? harness.navigateByUrl(url) : RouterTestingHarness.create(url).then((created) => (harness = created));
  await wait(200);
  await opening;
  const element = harness!.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const button = (name: string) => all('button').find((b) => (b.getAttribute('aria-label') ?? text(b.querySelector('app-room > span:not(.room)') ?? b)) === name)!;
  const tap = async (name: string, ms = 50) => {
    button(name).click();
    await wait(ms);
  };
  return {
    element, all, button, tap,
    heading: () => text(element.querySelector('h1')),
    clock: () => text(element.querySelector('.clock')),
    /** What the live regions say. The hidden one of the clock comes first. */
    said: () => all('[role=status]').map(text),
    pressed: () => all('.options [aria-pressed=true]').map(text),
    has: (part: string) => text(element)!.includes(part),
    leave: async (to = '/practice') => {
      const going = TestBed.inject(Router).navigateByUrl(to);
      await wait(100);
      await going;
    },
  };
}
const show = async (visible: boolean) => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visible ? 'visible' : 'hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  await wait(50);
};
const notSaved = 'Not saved yet. Kept on this device.';

describe('the start screen', () => {
  test('says how it goes, and starts one mock, also with two taps', async () => {
    const page = await open('/mock');
    expect(page.heading()).toBe('Mock exam');
    for (const part of ['50 questions in 63 minutes', 'our estimate', "Filipino, and this one doesn't", 'The clock keeps running']) expect(page.has(part), part).toBe(true);
    expect(page.has('Your last mock')).toBe(false);
    expect(page.all('input, details')).toEqual([]);
    expect(page.has('150')).toBe(false);
    page.button('Start the mock exam').click();
    await page.tap('Start the mock exam');
    await wait(100);
    expect(of('start').map(({ body }) => body)).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), count: 50 }]);
    expect(page.heading()).toBe('Question 1 of 3');
    expect(TestBed.inject(Router).url).toBe('/mock/m-1?q=q-1');
  });

  test('a start that fails says why below the button, and the next tap uses the same id', async () => {
    server.before.start = () => refusal('unavailable', 503);
    server.list = { last: { id: 'm-0', correct: 31, total: 50 } };
    const page = await open('/mock');
    const controls = () => page.all('main :is(a, button)').map(text);
    const before = controls();
    await page.tap('Start the mock exam');
    expect(text(page.element.querySelector('[role=alert]'))).toContain('Something went wrong');
    expect(page.has('r-1')).toBe(true);
    expect(controls()).toEqual(before);
    expect(page.all('a').find((a) => text(a) === 'Your last mock: 31 of 50')!.getAttribute('href')).toBe('/mock/m-0');
    server.before = {};
    await page.tap('Start the mock exam');
    const [first, second] = of('start').map(({ body }) => (body as unknown as { id: string }).id);
    expect(second).toBe(first);
  });

  test('offers 150 if the bank has enough, with 50 chosen first', async () => {
    server.list = { full: true };
    const page = await open('/mock');
    expect(page.all('label').map(text)).toEqual(['50 questions in 63 minutes', '150 questions in 3 hours 10 minutes, as long as the real exam']);
    const inputs = page.all('input') as HTMLInputElement[];
    expect(inputs.map((input) => input.checked)).toEqual([true, false]);
    inputs[1]!.click();
    await wait(50);

    // The bank has changed meanwhile: it names the size, and nothing above the button changes, also when she comes back to the app.
    server.before.start = () => refusal('not_found', 404);
    server.list = { full: false };
    const controls = () => page.all('main :is(a, button, label)').map(text);
    const before = controls();
    const alert = () => text(page.element.querySelector('[role=alert]'));
    const refused = 'There are not enough questions for a mock of 150 right now. Nothing was started.';
    await page.tap('Start the mock exam');
    for (const back of [false, true]) {
      if (back) document.dispatchEvent(new Event('visibilitychange'));
      await wait(50);
      expect([alert(), controls(), inputs.map((input) => input.isConnected && input.checked)]).toEqual([refused, before, [false, true]]);
    }
    expect(page.has('r-1')).toBe(false);
    await page.tap('Start the mock exam'); // never another size than the one she chose
    expect(alert()).toBe(refused);
    inputs[0]!.click();
    await wait(50);
    expect(alert()).toBe(refused);
    server.before = {};
    await page.tap('Start the mock exam');
    expect(of('start').map(({ body }) => (body as unknown as { count: number }).count)).toEqual([150, 150, 50]);
  });

  test('an open mock has no choice of size, and one of 150 says its own time', async () => {
    server.list = { full: true, open: { id: 'm-1', answered: 4, total: 149, deadline: deadline.toISOString() } };
    const page = await open('/mock');
    expect(page.all('input')).toEqual([]);
    expect(page.has('150 questions in 3 hours 10 minutes, the pace of the real exam')).toBe(true);
  });

  test('older mocks stand below the last one', async () => {
    server.list = {
      last: { id: 'm-9', correct: 31, total: 50 },
      older: [{ id: 'm-8', correct: 88, total: 150, endedOn: '2027-01-05' }, { id: 'm-7', correct: 20, total: 49, endedOn: '2026-12-31' }],
    };
    const page = await open('/mock');
    expect(text(page.element.querySelector('summary'))).toBe('Older mocks (2)');
    expect(page.all('a').slice(1).map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Your last mock: 31 of 50', '/mock/m-9'], ['January 5: 88 of 150', '/mock/m-8'], ['December 31: 20 of 49', '/mock/m-7'],
    ]);
  });

  test.each([[32 * minute, '31 minutes left'], [62 * minute + 1000, '1 minute left'], [2 * day, 'The time is over. See how it went.']])(
    'an open mock is one filled link, with its time (%i)', async (shift, line) => {
      server.shift = shift;
      server.list = { open: { id: 'm-1', answered: 4, total: 50, deadline: deadline.toISOString() } };
      vi.setSystemTime(began - 3 * 60 * minute); // the phone's clock is wrong
      const page = await open('/mock');
      expect(page.has(line)).toBe(true);
      expect(page.all('button')).toEqual([]);
      expect(page.all('a.main').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Continue the mock exam', '/mock/m-1']]);
    });

  test('a load that fails can be tried again', async () => {
    server.before.list = () => refusal('invalid', 400);
    const page = await open('/mock');
    server.before = {};
    await page.tap('Try again');
    expect(page.button('Start the mock exam')).toBeDefined();
  });
});

describe('the clock', () => {
  test('shows whole minutes from the server, whatever the phone says, and is no live region', async () => {
    for (const wrong of [-3, 3]) {
      vi.setSystemTime(began + wrong * 60 * minute);
      const page = await open();
      expect(page.clock()).toBe('Time left: 63 min');
      expect(page.element.querySelector('.clock')!.closest('[role=status], [aria-live]')).toBeNull();
      await wait(12 * minute);
      expect(page.clock()).toBe('Time left: 51 min');
      await page.leave();
      expect(of('finish')).toEqual([]);
      server.shift -= performance.now() - started; // the next one starts at the beginning again
    }
  });

  test('sleep costs nothing: 20 minutes later it shows the true time at once', async () => {
    const page = await open();
    server.shift = 20 * minute;
    vi.setSystemTime(Date.now() + 20 * minute); // the timers did not run
    await wait(1000);
    expect(page.clock()).toBe('Time left: 43 min');
  });

  test('a phone clock that jumps ahead during the mock ends nothing, and the next load puts it right', async () => {
    const page = await open();
    await page.tap('Option 3');
    vi.setSystemTime(Date.now() + 3 * 60 * minute);
    await wait(1100);
    expect(of('finish')).toEqual([]);
    expect([page.heading(), page.clock(), page.pressed()]).toEqual(['Question 1 of 3', 'Time left: 63 min', ['Option 3']]);

    // Back again: it shows too much until the page is visible once more, and a tap still counts as the newest.
    vi.setSystemTime(Date.now() - 6 * 60 * minute);
    await wait(1000);
    await page.tap('Option 4');
    expect(server.draft['q-1']).toMatchObject({ chosen: 4 });
    await show(true);
    expect([page.clock(), page.pressed()]).toEqual(['Time left: 63 min', ['Option 4']]);
    expect(moments).toEqual([]);
  });

  test('says "10 minutes left" and "1 minute left" once each', async () => {
    const page = await open();
    const heard: (string | undefined)[] = [];
    for (let i = 0; i < 125; i++) {
      await wait(30_000);
      const said = page.said()[0];
      if (said && said !== heard.at(-1)) heard.push(said);
    }
    expect(heard).toEqual(['10 minutes left', '1 minute left']);
    expect(page.said()).toHaveLength(2);
  });
});

describe('saving', () => {
  test('an answer can be changed and flagged, and shows at once; a reload brings back the same place', async () => {
    let reply!: () => void;
    server.before.PUT = () => new Promise<void>((resolve) => (reply = resolve));
    const page = await open();
    await wait(4800);
    await page.tap('Option 3');
    expect([page.pressed(), page.said()]).toEqual([['Option 3'], ['', '']]);
    await page.tap('Option 1');
    await page.tap('Flag');
    expect(page.pressed()).toEqual(['Option 1']);
    expect(page.button('Flagged ⚑').getAttribute('aria-pressed')).toBe('true');
    expect(of('PUT')).toHaveLength(1); // one at a time
    server.before = {};
    reply();
    await wait(50);
    expect(of('PUT').map(({ body }) => body.map(({ questionId, chosen, flagged }) => [questionId, chosen, flagged]))).toEqual([
      [['q-1', 3, undefined]], [['q-1', 1, true]], // the newest state, and all of it
    ]);
    expect(of('PUT')[0]!.body[0]!.ms).toBeGreaterThanOrEqual(4800);
    expect(server.draft['q-1']).toMatchObject({ chosen: 1, flagged: true });
    expect(localStorage).toHaveLength(0);

    await page.tap('Next');
    expect(page.heading()).toBe('Question 2 of 3');
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    expect(page.pressed()).toEqual([]);
    await page.leave();
    expect(TestBed.inject(Router).url).toBe('/practice');
    const again = await open('/mock/m-1?q=q-1');
    expect([again.heading(), again.pressed(), again.clock()]).toEqual(['Question 1 of 3', ['Option 1'], 'Time left: 63 min']);
    expect(again.button('Flagged ⚑')).toBeDefined();
    // Without a place in the address, the first question without an answer.
    await again.leave();
    expect((await open()).heading()).toBe('Question 2 of 3');
  });

  test('without a connection it tries after 2, 4, 8 and then every 15 seconds, says so, and moves nothing', async () => {
    const page = await open();
    const controls = () => page.all('main :is(a, button)');
    const before = controls();
    server.before.PUT = () => refusal('unavailable', 503);
    const from = performance.now() - started;
    await page.tap('Option 3');
    expect(page.said()).toEqual(['', notSaved]);
    expect(controls()).toEqual(before);
    await wait(60_000);
    expect(of('PUT').map(({ after }) => Math.round((after - from) / 1000))).toEqual([0, 2, 6, 14, 29, 44, 59]);
    expect(new Set(of('PUT').map(({ body }) => JSON.stringify(body))).size).toBe(1);

    // At once after a tap, with both answers.
    await page.tap('Next');
    await page.tap('Option 4');
    expect(of('PUT')).toHaveLength(8);
    expect(of('PUT').at(-1)!.body.map(({ questionId, chosen }) => [questionId, chosen])).toEqual([['q-1', 3], ['q-2', 4]]);
    server.before = {};
    window.dispatchEvent(new Event('online'));
    await wait(50);
    expect(page.said()).toEqual(['', '']);
    expect(server.draft).toMatchObject({ 'q-1': { chosen: 3 }, 'q-2': { chosen: 4 } });
    await wait(60_000);
    expect(of('PUT')).toHaveLength(9);
  });

  test('a load that began before a tap does not undo it', async () => {
    server.draft = { 'q-1': { chosen: 1, flagged: false, ms: 5, at: new Date(began - 1000).toISOString() } };
    const page = await open('/mock/m-1?q=q-1');
    let reply!: (response: Response) => void;
    const old = { id: 'm-1', now: serverTime(), deadline, questions: server.questions, draft: { ...server.draft }, result: null };
    server.before.GET = () => new Promise<Response>((resolve) => (reply = resolve));
    await show(true);
    await page.tap('Option 4');
    expect(server.draft['q-1']!.chosen).toBe(4); // saved, and nothing is kept any more
    expect(localStorage).toHaveLength(0);
    reply(Response.json(old));
    await wait(50);
    expect(page.pressed()).toEqual(['Option 4']);
  });

  test('answers given offline stay on the screen when an old reply comes after they are saved', async () => {
    for (const wayIn of ['online', 'visible', 'opening']) {
      const page = await open('/mock/m-1?q=q-1');
      server.offline = true;
      await page.tap('Option 3');
      await page.tap('Flag');
      let reply!: () => void;
      const old = { ...server.draft };
      server.before.GET = async () => {
        await new Promise<void>((resolve) => (reply = resolve));
        return Response.json({ id: 'm-1', now: serverTime(), deadline, questions: server.questions, draft: old, result: null });
      };
      if (wayIn === 'opening') await page.leave();
      server.offline = false;
      if (wayIn === 'online') window.dispatchEvent(new Event('online'));
      else if (wayIn === 'visible') await show(true);
      const now = wayIn === 'opening' ? await open('/mock/m-1?q=q-1') : page;
      if (wayIn === 'opening') await TestBed.inject(Saver).sendAll(); // as Today does, which she has just left
      await wait(50);
      expect(server.draft['q-1'], wayIn).toMatchObject({ chosen: 3, flagged: true });
      expect(localStorage, wayIn).toHaveLength(0);
      reply();
      await wait(50);
      expect([now.pressed(), now.button('Flagged ⚑') !== undefined], wayIn).toEqual([['Option 3'], true]);
      server.before = {};
      server.draft = {};
      await now.leave();
    }
  });

  test.each(['with the change before it', 'before both changes', 'with a change whose reply is lost'])(
    'a change back to what an old load says is still sent (a load that begins %s)', async (when) => {
      server.draft = { 'q-1': { chosen: 2, flagged: true, ms: 5, at: new Date(began - 1000).toISOString() } };
      const page = await open('/mock/m-1?q=q-1');
      const saves: (() => void)[] = [];
      server.before.PUT = async () => {
        await new Promise<void>((resolve) => saves.push(resolve));
        if (saves.length > 1 || !when.includes('lost')) return;
        for (const { questionId, ...change } of of('PUT')[0]!.body) server.draft[questionId] = merge(server.draft[questionId], change, serverTime());
        return refusal('unavailable', 503);
      };
      let reply!: () => void;
      server.before.GET = async () => {
        const old = { ...server.draft }; // it reads before the change is saved
        await new Promise<void>((resolve) => (reply = resolve));
        return Response.json({ id: 'm-1', now: serverTime(), deadline, questions: server.questions, draft: old, result: null });
      };
      if (when.includes('both')) await show(true);
      else server.offline = true;
      await page.tap('Option 3');
      await page.tap('Flagged ⚑');
      server.offline = false;
      if (!when.includes('both')) window.dispatchEvent(new Event('online'));
      await wait(50);
      await page.tap('Option 2');
      await page.tap('Flag');
      reply();
      await wait(50);
      expect([page.pressed(), page.button('Flagged ⚑') !== undefined]).toEqual([['Option 2'], true]);
      for (let i = 0; i < 4; i++) {
        saves[i]?.();
        await wait(3000);
      }
      expect(server.draft['q-1']).toMatchObject({ chosen: 2, flagged: true });
      expect([page.pressed(), page.said()[1]]).toEqual([['Option 2'], '']);
      expect(localStorage).toHaveLength(0);
    });

  test('a change whose reply was lost is sent once more and no further, also if the phone is ahead', async () => {
    let page = await open('/mock/m-1?q=q-1');
    vi.setSystemTime(Date.now() + 5 * minute); // so the server lowers the time of the change to its own
    server.before.PUT = () => {
      if (of('PUT').length > 1) return;
      for (const { questionId, ...change } of of('PUT')[0]!.body) server.draft[questionId] = merge(server.draft[questionId], change, serverTime());
      throw new TypeError('lost');
    };
    await page.tap('Option 3');
    expect(Date.parse(of('PUT')[0]!.body[0]!.at)).toBeGreaterThan(Date.parse(server.draft['q-1']!.at));
    expect(localStorage).toHaveLength(1);
    loadApp();
    page = await open('/mock/m-1?q=q-1');
    await wait(60_000);
    expect(of('PUT')).toHaveLength(2);
    expect(localStorage).toHaveLength(0);
    expect([page.pressed(), page.said()[1], server.draft['q-1']!.chosen]).toEqual([['Option 3'], '', 3]);
  });

  test('a change back to what the server has is still sent after a reload, with a request of the old page on its way', async () => {
    server.draft = { 'q-1': { chosen: 2, flagged: false, ms: 5, at: new Date(began - 1000).toISOString() } };
    let page = await open('/mock/m-1?q=q-1');
    const saves: (() => void)[] = [];
    server.before.PUT = () => new Promise<void>((resolve) => saves.push(resolve));
    await page.tap('Option 3');
    await page.tap('Option 2'); // it waits, because one request goes at a time
    loadApp();
    page = await open('/mock/m-1?q=q-1');
    expect(page.pressed()).toEqual(['Option 2']);
    for (let i = 0; i < 3; i++) {
      saves[i]?.();
      await wait(50);
    }
    expect(server.draft['q-1']!.chosen).toBe(2);
    expect(localStorage).toHaveLength(0);
  });

  test('a refused change disappears, also if a load was on its way', async () => {
    const page = await open('/mock/m-1?q=q-1');
    server.offline = true;
    await page.tap('Option 3');
    server.offline = false;
    server.before.PUT = () => refusal('invalid', 400);
    server.before.GET = () => new Promise<void>((resolve) => setTimeout(resolve, 500));
    window.dispatchEvent(new Event('online'));
    await wait(1500);
    expect([page.pressed(), page.said()[1]]).toEqual([[], 'Not saved. Please choose again.']);
  });

  test('time with the app hidden does not count, also when the connection comes back meanwhile', async () => {
    const page = await open('/mock/m-1?q=q-1');
    await wait(5000);
    await show(false);
    await wait(10 * minute);
    window.dispatchEvent(new Event('online'));
    await wait(10 * minute);
    await show(true);
    await wait(3000);
    await page.tap('Option 3');
    expect(server.draft['q-1']!.ms).toBeGreaterThanOrEqual(8000);
    expect(server.draft['q-1']!.ms).toBeLessThan(10_000);
  });

  test('a load shows what another device did, and keeps the place when a question is withdrawn', async () => {
    const page = await open('/mock/m-1?q=q-2');
    server.draft['q-2'] = { chosen: 2, flagged: true, ms: 1, at: serverTime().toISOString() };
    await show(true);
    expect([page.pressed(), page.button('Flagged ⚑') !== undefined]).toEqual([['Option 2'], true]);
    server.questions = [question(1), question(3)];
    await show(true);
    expect([page.heading(), page.has('Stem 3')]).toEqual(['Question 2 of 2', true]);
  });

  test('what a closed tab left goes out when the mock opens, and with Today', async () => {
    const at = new Date(began + 1).toISOString();
    localStorage.setItem('mock:m-1:q-2', JSON.stringify({ chosen: 3, ms: 9, at }));
    localStorage.setItem('mock:m-1:q-3', '{"chosen":9,"ms":1,"at":"x"}'); // broken, so it doesn't hold up the other
    const page = await open('/mock/m-1?q=q-2');
    expect(page.pressed()).toEqual(['Option 3']);
    expect(of('PUT').map(({ body }) => body)).toEqual([[{ questionId: 'q-2', chosen: 3, ms: 9, at }]]);
    expect(localStorage.getItem('mock:m-1:q-2')).toBeNull();
    await page.leave();

    localStorage.setItem('mock:m-1:q-1', JSON.stringify({ chosen: 4, ms: 9, at }));
    server.list = { open: { id: 'm-1', answered: 1, total: 3, deadline: deadline.toISOString() } };
    const loading = TestBed.inject(Session).load();
    await wait(50);
    await loading;
    const today = await open('/');
    expect(server.draft['q-1']!.chosen).toBe(4);
    expect(today.all('app-mock-entry a').map((a) => [text(a.querySelector('span:not(.room)')), a.getAttribute('href')])).toEqual([['Continue mock', '/mock']]);
  });

  test('a change that is refused is dropped, and the screen goes back to what the server has', async () => {
    const page = await open();
    server.before.PUT = () => new Promise((resolve) => setTimeout(() => resolve(refusal('invalid', 400)), 30));
    await page.tap('Option 3', 100);
    expect(page.said()[1]).toBe('Not saved. Please choose again.');
    expect(page.pressed()).toEqual([]);
    expect(localStorage).toHaveLength(0);
    server.before = {};
    await page.tap('Option 3');
    expect([page.said()[1], page.pressed()]).toEqual(['', ['Option 3']]);
  });

  test.each(['is saved', 'is not saved yet'])('a refused change is told also if she taps meanwhile and that tap %s', async (then) => {
    const page = await open('/mock/m-1?q=q-1');
    server.before.PUT = async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      if (of('PUT').length === 1) return refusal('invalid', 400);
      return then !== 'is saved' && of('PUT').length === 2 ? refusal('unavailable', 503) : undefined;
    };
    await page.tap('Option 3');
    await page.tap('Next');
    await page.tap('Option 4');
    await wait(1000);
    expect(of('PUT').map(({ body }) => body.map(({ questionId }) => questionId))).toEqual([['q-1'], ['q-2']]);
    expect([page.said()[1], page.pressed()]).toEqual(['Not saved. Please choose again.', ['Option 4']]);
    await wait(2000);
    expect(server.draft).toEqual({ 'q-2': expect.objectContaining({ chosen: 4 }) });
    await page.tap('Previous');
    expect(page.pressed()).toEqual([]);
  });

  test('without a sign-in the changes stay kept', async () => {
    const page = await open();
    server.before.PUT = () => refusal('signed_out', 401);
    await page.tap('Option 3');
    expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' });
    expect(localStorage.getItem('mock:m-1:q-1')).toContain('"chosen":3');
  });

  test('it works without storage', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });
    const page = await open();
    server.offline = true;
    await page.tap('Option 3');
    server.offline = false;
    await wait(2500);
    expect(server.draft['q-1']!.chosen).toBe(3);
  });
});

describe('the views', () => {
  test('the bar leads through all questions, and a tap on a number opens it', async () => {
    const page = await open('/mock/m-1?q=q-1');
    const bar = () => page.all('.steps button').map(text);
    expect(bar()).toEqual(['All questions', 'Previous', 'Next']);
    expect(page.button('Previous').getAttribute('aria-disabled')).toBe('true');
    await page.tap('Previous');
    expect(page.heading()).toBe('Question 1 of 3');
    await page.tap('Option 3');
    await page.tap('Flag');
    const next = page.button('Next');
    await page.tap('Next');
    expect(page.button('Next')).toBe(next); // so quick taps go on
    await page.tap('Next');
    expect(bar()).toEqual(['All questions', 'Previous', 'Check and finish']);
    expect(page.button('Check and finish')).not.toBe(next);

    await page.tap('Check and finish');
    expect([page.heading(), page.clock()]).toEqual(['All questions', 'Time left: 63 min']);
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    expect(page.has('1 of 3 answered, 1 flagged')).toBe(true);
    expect(page.all('ol button').map((b) => b.getAttribute('aria-label'))).toEqual(['Question 1, answered, flagged', 'Question 2, blank', 'Question 3, blank']);
    await page.tap('Question 2, blank');
    expect(page.heading()).toBe('Question 2 of 3');
  });

  test('"First blank question" opens it, and does nothing if there is none', async () => {
    const at = new Date(began).toISOString();
    server.draft = { 'q-1': { chosen: 1, flagged: false, ms: 1, at }, 'q-2': { chosen: null, flagged: true, ms: 1, at } };
    const page = await open('/mock/m-1?q=all');
    expect(page.all('.steps button').map(text)).toEqual(['First blank question', 'Finish the exam']);
    await page.tap('First blank question');
    expect(page.heading()).toBe('Question 2 of 3');
    await page.tap('Option 3');
    await page.tap('Next');
    await page.tap('Option 3');
    await page.tap('Check and finish');
    expect(page.button('First blank question').getAttribute('aria-disabled')).toBe('true');
    await page.tap('First blank question');
    expect(page.heading()).toBe('All questions');
  });

  test('the end takes two taps in two views, and says what is blank', async () => {
    const page = await open('/mock/m-1?q=all');
    await page.tap('Finish the exam');
    expect(page.heading()).toBe('Finish now?');
    expect(page.has("3 questions are blank and count as wrong. You can't change anything afterwards.")).toBe(true);
    await page.tap('Back to the questions');
    expect(page.heading()).toBe('All questions');
    for (const n of [1, 2]) {
      await page.leave(`/mock/m-1?q=q-${n}`);
      await page.leave('/practice');
      const again = await open(`/mock/m-1?q=q-${n}`);
      await again.tap('Option 3');
      await again.leave();
    }
    const last = await open('/mock/m-1?q=finish');
    expect(last.has("1 question is blank and counts as wrong. You can't")).toBe(true);
    expect(of('finish')).toEqual([]);
  });
});

describe('the end by her', () => {
  test('sends what is kept first, and shows the result once', async () => {
    const page = await open();
    server.before.PUT = () => refusal('unavailable', 503);
    await page.tap('Option 3');
    await page.tap('All questions');
    await page.tap('Finish the exam');
    await page.tap('Finish and see my score');
    expect(of('finish')).toEqual([]);
    expect(page.all('main > app-problem')).toHaveLength(1);
    expect(page.heading()).toBe('Finish now?');

    server.before = { finish: () => new Promise((resolve) => setTimeout(resolve, 10_000)) };
    page.button('Finish and see my score').click();
    await wait(100);
    page.button('Grading your answers…').click();
    await page.tap('Back to the questions');
    expect(page.heading()).toBe('Finish now?');
    await wait(6000);
    expect(page.has('Still grading, 6 seconds so far.')).toBe(true);
    expect(server.draft['q-1']!.chosen).toBe(3);
    expect(moments).toEqual([]);
    await wait(5000);
    expect(of('finish')).toHaveLength(1);
    expect(page.heading()).toBe('You got 1 of 3');
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    expect(page.all('main :is(p, li)').map(text)).toEqual([
      '+110 XP', '1 was blank.', 'Your miss is a card now. It explains every option.', 'You used 58 of 63 minutes.',
      'This is not a prediction of your exam score.', 'Verbal Ability 1 of 2', 'Numerical Ability 0 of 1',
    ]);
    expect(page.all('main a').map((a) => [text(a), a.className, a.getAttribute('href')])).toEqual([
      ['See your miss', 'main', '/mock/m-1/answers'], ['Back to Today', 'tile', '/'], ['Mistake Notebook', 'tile', '/mistakes'],
    ]);
    expect(moments).toEqual(['mockDone']);
    await page.leave();
    expect(moments).toEqual(['mockDone', 'left']);

    // Opened again later, it is only a result.
    expect((await open()).heading()).toBe('You got 1 of 3');
    expect(moments).toEqual(['mockDone', 'left']);
  });

  test.each([[{ answered: 3, correct: 1 }, 'See your 2 misses'], [{ answered: 1, correct: 1 }, 'See your answers'], [{ answered: 0, correct: 0 }, 'See your answers']])(
    'the main button says what there is to see (%j)', async (score, name) => {
      server.result = { ...server.graded, ...score };
      const page = await open();
      expect(page.all('a.main').map(text)).toEqual([name]);
    });

  test('a lost reply is no problem: the next tap gets the result', async () => {
    const page = await open('/mock/m-1?q=finish');
    server.before.finish = () => {
      server.result = server.graded;
      throw new TypeError('lost');
    };
    await page.tap('Finish and see my score');
    expect(page.all('app-problem')).toHaveLength(1);
    server.before = {};
    await page.tap('Finish and see my score');
    expect(page.heading()).toBe('You got 1 of 3');
    expect(moments).toEqual(['mockDone']);
  });

  test('an end on another device shows the result after the next tap', async () => {
    const page = await open();
    server.result = server.graded;
    await page.tap('Option 3', 200);
    expect(page.heading()).toBe('You got 1 of 3');
    expect(page.has("1 answer arrived after the end, so it doesn't count.")).toBe(true);
    expect(of('finish')).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });
});

test('an end that two replies tell is one end, and the late answers stay counted', async () => {
  const page = await open('/mock/m-1?q=finish');
  server.before.finish = () => new Promise<void>((resolve) => setTimeout(resolve, 5000));
  await page.tap('Finish and see my score');
  server.result = server.graded; // the reply is still on its way
  localStorage.setItem('mock:m-1:q-2', JSON.stringify({ chosen: 3, ms: 9, at: serverTime().toISOString() })); // another tab
  await show(true);
  expect(page.has("1 answer arrived after the end, so it doesn't count.")).toBe(true);
  await wait(6000);
  expect(page.has("1 answer arrived after the end, so it doesn't count.")).toBe(true);
  expect(moments).toEqual(['mockDone']);
});

describe('the end by the clock', () => {
  test('sends the last answer, asks the server for its time, and only then grades', async () => {
    const page = await open();
    await wait(62 * minute + 55_000);
    server.before.finish = () => new Promise((resolve) => setTimeout(resolve, 8000));
    server.before.PUT = () => new Promise((resolve) => setTimeout(resolve, 6000));
    await page.tap('Option 3');
    expect(of('finish')).toEqual([]);
    await wait(8000);
    expect(page.heading()).toBe('Time is up. Grading your answers…');
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    expect(page.all('main :is(a, button)')).toEqual([]);
    expect(page.has('seconds so far')).toBe(true);
    const order = sent.slice(1).map(({ what }) => what);
    expect(order).toEqual(['PUT', 'GET', 'finish']);
    expect(server.draft['q-1']!.chosen).toBe(3);
    expect(serverTime().getTime()).toBeGreaterThanOrEqual(deadline.getTime());
    await wait(8000);
    expect(page.heading()).toBe('You got 1 of 3');
    expect(moments).toEqual(['mockDone']);
  });

  test('without a connection it says so and tries again by itself, and counts the answers that came too late', async () => {
    const page = await open();
    await wait(62 * minute);
    server.offline = true;
    await page.tap('Option 3');
    await page.tap('Flag');
    await page.tap('Next');
    await page.tap('Option 4');
    await page.tap('Next');
    await page.tap('Flag'); // a flag is no answer
    await wait(2 * minute);
    expect(page.heading()).toBe('Time is up. Grading your answers…');
    expect(text(page.element.querySelector('[role=alert]'))).toContain('Check your connection');
    expect(page.button('Try again')).toBeDefined();
    server.offline = false;
    await wait(16_000);
    expect(page.heading()).toBe('You got 1 of 3');
    expect(page.has("2 answers arrived after the end, so they don't count.")).toBe(true);
    expect(localStorage).toHaveLength(0);
    expect(of('finish')).toHaveLength(1);
  });

  test('an answer whose reply was lost is not called late', async () => {
    const page = await open();
    await wait(62 * minute + 50_000);
    let lost = true;
    server.before.PUT = () => {
      if (!lost) return;
      lost = false;
      server.draft['q-1'] = { chosen: 3, flagged: false, ms: 1, at: serverTime().toISOString() };
      server.offline = true;
      throw new TypeError('lost');
    };
    await page.tap('Option 3');
    await wait(minute);
    server.offline = false;
    await wait(16_000);
    expect(page.heading()).toBe('You got 1 of 3');
    expect(page.has('after the end')).toBe(false);
  });

  test('an answer that can still count is not left behind by a failed save', async () => {
    const page = await open();
    await wait(62 * minute + 58_000);
    server.before.PUT = () => refusal('unavailable', 503);
    await page.tap('Option 3');
    await wait(5000);
    expect(of('finish')).toEqual([]);
    server.before = {};
    await wait(16_000);
    expect(server.draft['q-1']!.chosen).toBe(3);
    expect(page.heading()).toBe('You got 1 of 3');
  });

  test('a mock that ran out days ago is graded when she opens it', async () => {
    server.shift = 2 * day;
    const page = await open();
    expect(page.heading()).toBe('You got 1 of 3');
    expect(sent.map(({ what }) => what).filter((what) => what !== 'GET')).toEqual(['finish']);
    expect(moments).toEqual(['mockDone']);
  });
});

test("a mock that doesn't exist leads to Today, and a load that fails can be tried again", async () => {
  server.before.GET = () => refusal('unavailable', 503);
  const page = await open();
  await wait(1500);
  expect(page.heading()).toBe('The mock exam could not load');
  server.before.GET = () => refusal('not_found', 404);
  await page.tap('Try again');
  await wait(100);
  expect(TestBed.inject(Router).url).toBe('/');
});
