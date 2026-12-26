// The chest on Today: when it shows, what a tap sends, and that it never stands in the way.
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { ChestState } from '../../../../shared/chest';
import type { Today as TodayReply } from '../../../../shared/quiz';
import { Moments } from '../moments';
import { Session } from '../session';
import { Today } from '../today';
import { chest } from './providers';

@Component({ template: 'Another screen' })
class Other {}

const planOf = (left: number, more: Partial<TodayReply> = {}): TodayReply => ({
  open: null, due: 0, diagnostic: { id: 'd-1', answered: 40, total: 40, finished: true }, plan: { size: 20, left, lessonDone: true }, ...more,
});
type Last = NonNullable<ChestState['last']>;
const lastOf = (more: Partial<Last> = {}): Last => ({
  day: '2027-01-05', kind: 'note', title: 'Well done', body: 'One\nTwo <b>', sticker: null, recap: { lessons: [], reviews: 0, mastered: 0 }, ...more,
});
const yesterday = lastOf({ day: '2027-01-04', title: 'Yesterday' });
const refused = (error = 'unavailable', status = 503) => Response.json({ error, requestId: 'r-1' }, { status });
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

type Reply = () => object | Promise<Response>;
/** What the server says now. */
let plan: TodayReply;
let look: Reply;
let tap: Reply;
/** Lets a kept answer be saved. */
let save: () => void;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function open() {
  const asked: string[] = [];
  const moments: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    asked.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === '/api/today') return Response.json(plan);
    if (url.endsWith('/answers')) await new Promise<void>((resolve) => (save = resolve));
    if (url !== '/api/chest' && !url.startsWith('/api/treats/')) return Response.json({ id: 'any' });
    const reply = await (init?.method === 'POST' ? tap() : look());
    return reply instanceof Response ? reply : Response.json(reply);
  });
  const routes = [{ path: '', component: Today }, { path: '**', component: Other }];
  TestBed.configureTestingModule({ providers: [provideRouter(routes), ...chest] });
  await TestBed.inject(Session).load();
  TestBed.inject(Moments).listen(({ kind }) => void moments.push(kind));
  const harness = await RouterTestingHarness.create('/');
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const textsOf = (selector: string) => [...element.querySelectorAll(selector)].map((e) => e.textContent!.trim());
  return {
    element, moments, textsOf,
    posts: () => asked.filter((request) => request === 'POST /api/chest').length,
    treatsSent: () => asked.filter((request) => request.startsWith('POST /api/treats/')),
    asks: () => asked.filter((request) => request === 'GET /api/chest').length,
    button: () => element.querySelector<HTMLButtonElement>('app-chest-button button'),
    label: () => element.querySelector('app-chest-button button')?.textContent!.trim(),
    line: () => element.querySelector('app-start-plan [role=status]')!.textContent!.trim(),
    /** The row of the chest. */
    row: () => element.querySelector('app-chest-status [role=status]')!.textContent!.trim(),
    problem: () => element.querySelector('app-start-plan [role=alert]')?.textContent!.trim(),
    filled: () => textsOf('button:not(.quiet)'),
    /** The bold texts that have a room in the place of the problem. */
    rooms: () => [...element.querySelectorAll<HTMLElement>('app-start-plan .room > .bold[data-longest]')].map((e) => e.dataset['longest']),
    leave: () => TestBed.inject(Router).navigateByUrl('/somewhere'),
  };
}
/** What stands below everything else on that day. */
const goOn = 'Continue your practice (3 of 10 answered)';
beforeEach(() => {
  plan = planOf(0, { open: { id: 'p-1', answered: 3, total: 10 } });
  look = () => ({ ready: true, last: yesterday });
  tap = () => ({ ready: false, last: lastOf() });
});

test('the chest waits where the main button was; two taps open it once, and its content takes the focus', async () => {
  let arrive!: (response: Response) => void;
  tap = () => new Promise((resolve) => (arrive = resolve));
  const page = await open();
  await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
  expect(page.filled()).toEqual(['Open your chest']);
  expect([page.line(), page.row()]).toEqual(['Done for today. More practice is here if you want it.', 'Your chest is ready.']);
  expect(page.element.querySelector('app-start-plan .room app-chest-button')).not.toBeNull();
  expect(page.textsOf('.title')).toEqual(['Yesterday']); // hers until she opens the next one

  const button = page.button()!;
  button.focus();
  button.click();
  button.click();
  await vi.waitFor(() => expect(page.label()).toBe('Opening…'));
  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(page.element.querySelector('app-start-practice button')!.getAttribute('aria-disabled')).toBe('false');
  arrive(Response.json({ ready: false, last: lastOf() }));
  await vi.waitFor(() => expect(page.textsOf('h2, .title, .body')).toEqual(['A note for you', 'Well done', 'One\nTwo <b>']));
  await vi.waitFor(() => expect(document.activeElement).toBe(page.element.querySelector('h2')));
  expect(page.textsOf('.done')).toEqual(['Done for today']);
  expect(page.line()).toBe('More practice is here if you want it.');
  expect(page.row()).toBe("Today's chest is open. Tomorrow's plan opens the next one.");
  // Below what she can go on with.
  expect([...page.element.querySelectorAll('.more > *')].map((e) => e.tagName)).toEqual(['A', 'APP-CHEST-CONTENT']);
  expect(page.textsOf('.more a')).toEqual([goOn]);
  await pause();
  expect([page.posts(), page.moments]).toEqual([1, ['planDone']]);
});

test('later it stands there quietly, whatever the plan says', async () => {
  look = () => ({ ready: false, last: lastOf() });
  for (const left of [0, 20]) {
    plan = planOf(left);
    const page = await open();
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
    await pause();
    expect([page.button(), page.moments, document.activeElement]).toEqual([null, [], document.body]);
    expect(page.textsOf('.done')).toHaveLength(left ? 0 : 1);
    page.element.remove();
    TestBed.resetTestingModule();
  }
});

test('without a chest only its row names it', async () => {
  look = () => ({ ready: false, last: null });
  plan = planOf(20);
  const page = await open();
  await vi.waitFor(() => expect(page.asks()).toBe(1));
  await pause();
  expect(page.element.querySelector('app-chest-content')!.childElementCount).toBe(0);
  expect(page.row()).toBe('Your daily chest');
  expect(page.element.textContent!.match(/chest|surprise/gi)).toHaveLength(1);
});

test('a chest that fails to open says so above the same button, and the next tap opens it', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  tap = () => refused();
  const page = await open();
  await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
  page.button()!.click();
  await vi.advanceTimersByTimeAsync(1100);
  await vi.waitFor(() => expect(page.problem()).toBe(
    'Your chest could not open. Try again in a minute.',
  ));
  expect(page.rooms()).toContain(page.problem());
  expect([page.posts(), page.label(), page.line()]).toEqual([2, 'Open your chest', '']);
  expect(page.textsOf('.more .code')[0]).toContain('r-1');
  expect(page.textsOf('.title')).toEqual(['Yesterday']);
  tap = () => ({ ready: false, last: lastOf() });
  page.button()!.click();
  await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
  expect([page.problem(), page.moments]).toEqual([undefined, ['planDone']]);
});

test('after midnight it says that a new day has started, and the plan of the new day stands there', async () => {
  const page = await open();
  await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
  plan = planOf(20);
  look = tap = () => ({ ready: false, last: yesterday });
  page.button()!.click();
  await vi.waitFor(() => expect(page.textsOf('app-start-plan button')).toEqual(['Practise 20 questions']));
  await vi.waitFor(() => expect(page.asks()).toBe(2));
  await pause();
  expect(page.problem()).toBe('A new day has started, with a new chest to earn.');
  expect(page.rooms()).toContain(page.problem());
  expect([page.moments, page.textsOf('.title')]).toEqual([[], ['Yesterday']]);
});

describe('a chest that can’t load', () => {
  test('is offered again after the plan, and everything else works meanwhile', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    look = () => refused();
    const page = await open();
    await vi.waitFor(() => expect(page.textsOf('.done')).toEqual(['Done for today']));
    expect(page.textsOf('.more a')).toEqual([]); // what stands below waits for the chest
    await vi.advanceTimersByTimeAsync(1100);
    await vi.waitFor(() => expect(page.label()).toBe('Try again'));
    expect(page.problem()).toBe('Done for today. Your chest could not load.');
    expect(page.rooms()).toContain(page.problem());
    expect(page.filled()).toEqual([]);
    expect(page.textsOf('.more a')).toEqual([goOn]);
    look = () => ({ ready: true, last: null });
    page.button()!.focus();
    page.button()!.click();
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
    expect(page.problem()).toBeUndefined();
    await vi.waitFor(() => expect(document.activeElement).toBe(page.button()));
  });

  test('is no matter before the plan is done', async () => {
    look = () => refused('invalid', 400);
    plan = planOf(5, { open: { id: 'p-1', answered: 10, total: 10 } });
    const page = await open();
    await vi.waitFor(() => expect(page.textsOf('.more a')).toHaveLength(1));
    expect([page.problem(), page.button()]).toEqual([undefined, null]);
    expect(page.element.querySelector('.code')).toBeNull();
  });
});

test('if she leaves Today while it opens, nothing is celebrated on the next screen or later', async () => {
  let arrive!: (response: Response) => void;
  tap = () => new Promise((resolve) => (arrive = resolve));
  const page = await open();
  await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
  page.button()!.click();
  await page.leave();
  arrive(Response.json({ ready: false, last: lastOf() }));
  await pause();
  look = () => ({ ready: false, last: lastOf() });
  await TestBed.inject(Router).navigateByUrl('/');
  await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
  await pause();
  expect([page.moments, page.button()]).toEqual([[], null]);
});

test.each<[string, Partial<Last>, string[]]>([
  ['a treat after a full day', { kind: 'treat', body: null }, ['A treat for you', 'Well done', 'Tuesday, January 5', "That was a full day's work."]],
  ['a sticker', { kind: 'sticker', title: 'A cat on grid paper', body: null, sticker: 'cat-grid', recap: { lessons: ['Must it be true?'], reviews: 1, mastered: 1 } }, [
    'A sticker for you', 'A cat on grid paper', 'Tuesday, January 5', 'Lesson finished: Must it be true?', '1 old mistake answered right', '1 mistake mastered',
  ]],
  ['something else', { kind: 'theme', body: null, recap: { lessons: [], reviews: 5, mastered: 2 } }, [
    'Something for you', 'Well done', 'Tuesday, January 5', '5 old mistakes answered right', '2 mistakes mastered',
  ]],
])('it shows %s', async (_name, more, lines) => {
  look = () => ({ ready: false, last: lastOf(more) });
  const page = await open();
  await vi.waitFor(() => expect(page.textsOf('app-chest-content :is(h2, p)')).toEqual(lines));
  expect(page.element.querySelector('app-sticker-art .body') !== null).toBe(more.sticker !== undefined);
});

describe('a chest that keeps her waiting', () => {
  const below = (page: Awaited<ReturnType<typeof open>>) => [...page.element.querySelectorAll('.more > *')].map((e) => e.outerHTML);

  test('does not hold what stands below for longer than 3 seconds, and moves nothing if it comes later', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let arrive!: (response: Response) => void;
    look = () => new Promise((resolve) => (arrive = resolve));
    const page = await open();
    await vi.advanceTimersByTimeAsync(2000);
    expect(page.textsOf('.more a')).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(page.textsOf('.more a')).toEqual([goOn]);
    const before = below(page);
    arrive(Response.json({ ready: true, last: yesterday }));
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest')); // its place was reserved
    expect(below(page)).toEqual(before);

    // The next opening shows it, also if the server is as slow again.
    await page.leave();
    await TestBed.inject(Router).navigateByUrl('/');
    await vi.advanceTimersByTimeAsync(3000);
    expect(page.textsOf('.title')).toEqual(['Yesterday']);
    expect(page.textsOf('.more a')).toEqual([goOn]);
  });

  test.each<[string, (page: Awaited<ReturnType<typeof open>>) => void]>([
    ['the tab becomes visible again', () => document.dispatchEvent(new Event('visibilitychange'))],
    ['a kept answer is saved', () => save()],
  ])('stays out when %s, until the next Today', async (_name, loadAgain) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    localStorage.setItem('unsent:s-1', JSON.stringify({ id: 'a-1', questionId: 'q-1', chosen: 1, ms: 5 }));
    look = () => new Promise(() => {});
    const page = await open();
    await vi.advanceTimersByTimeAsync(3000);
    const before = below(page);
    expect(page.textsOf('.more a')).toEqual([goOn]);
    look = () => ({ ready: false, last: yesterday });
    loadAgain(page);
    await vi.waitFor(() => expect(page.asks()).toBe(2));
    await vi.advanceTimersByTimeAsync(3000);
    expect(below(page)).toEqual(before);
    await page.leave();
    await TestBed.inject(Router).navigateByUrl('/');
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Yesterday']));
  });

  test('and a newer one do not replace what is drawn, until the next Today', async () => {
    const page = await open();
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Yesterday']));
    const before = below(page);
    look = () => ({ ready: false, last: lastOf() }); // opened on another screen
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.button()).toBeNull());
    await pause();
    expect(below(page)).toEqual(before);
    await page.leave();
    await TestBed.inject(Router).navigateByUrl('/');
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
  });

  test('is there at once when she opens it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let arrive!: (response: Response) => void;
    look = () => new Promise((resolve) => (arrive = resolve));
    const page = await open();
    await vi.advanceTimersByTimeAsync(3000);
    arrive(Response.json({ ready: true, last: null }));
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
    page.button()!.click();
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
    expect(page.moments).toEqual(['planDone']);
  });
});

describe('a message about a tap on the chest', () => {
  const again = () => document.dispatchEvent(new Event('visibilitychange'));

  async function failed() {
    tap = () => refused('invalid', 400);
    const page = await open();
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
    page.button()!.click();
    await vi.waitFor(() => expect(page.problem()).toContain('Your chest could not open.'));
    return page;
  }

  test.each<[string, number, ChestState]>([
    ['the chest was opened elsewhere', 0, { ready: false, last: lastOf() }],
    ['a new day has started', 20, { ready: false, last: yesterday }],
  ])('goes away when %s', async (_name, left, state) => {
    const page = await failed();
    again();
    await vi.waitFor(() => expect(page.asks()).toBe(2));
    await pause();
    expect(page.problem()).toContain('Your chest could not open.'); // it still waits
    plan = planOf(left);
    look = () => state;
    again();
    await vi.waitFor(() => expect(page.problem()).toBeUndefined());
    expect(page.button()).toBeNull();
  });

  test('goes away when she taps another button', async () => {
    const page = await failed();
    page.element.querySelector<HTMLButtonElement>('app-start-practice button')!.click();
    await vi.waitFor(() => expect(page.problem()).toBeUndefined());
  });

  test('about the new day stays when Today looks again, and goes with the next tap', async () => {
    const page = await open();
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
    plan = planOf(20);
    look = tap = () => ({ ready: false, last: yesterday });
    page.button()!.click();
    await vi.waitFor(() => expect(page.asks()).toBe(2));
    again();
    await vi.waitFor(() => expect(page.asks()).toBe(3));
    await pause();
    expect(page.problem()).toBe('A new day has started, with a new chest to earn.');
    page.element.querySelector<HTMLButtonElement>('app-start-plan button')!.click();
    await vi.waitFor(() => expect(page.problem()).toBeUndefined());
  });
});

describe('a treat', () => {
  const treatOf = (title: string) => ({ title, body: `About ${title}`, openedOn: '2027-01-05' });

  test('opens after the chest and before the next treat, each by its own button, and a double tap opens one', async () => {
    look = () => ({ ready: true, last: null, treat: 't-1' });
    tap = () => ({ ready: false, last: lastOf(), treat: 't-1' });
    const page = await open();
    await vi.waitFor(() => expect(page.label()).toBe('Open your chest'));
    page.button()!.click();
    await vi.waitFor(() => expect(page.label()).toBe('Open your treat'));
    const first = page.button()!;
    tap = () => ({ ready: false, last: lastOf(), treat: 't-2', treats: [treatOf('One')] });
    first.click();
    first.click();
    await vi.waitFor(() => expect(page.textsOf('li .title')).toEqual(['One']));
    await vi.waitFor(() => expect(document.activeElement?.id).toBe('treats'));
    expect([page.label(), page.button() === first]).toEqual(['Open your treat', false]);
    expect(page.textsOf('app-chest-content h2')).toEqual(['A note for you', 'Your treats']);
    tap = () => ({ ready: false, last: lastOf(), treats: [treatOf('Two'), treatOf('One')] });
    page.button()!.click();
    await vi.waitFor(() => expect(page.button()).toBeNull());
    expect(page.textsOf('li p')).toEqual(['Two', 'About Two', 'Opened on January 5', 'One', 'About One', 'Opened on January 5']);
    expect(page.treatsSent()).toEqual(['POST /api/treats/t-1', 'POST /api/treats/t-2']);
    expect([page.posts(), page.moments]).toEqual([1, ['planDone', 'opened', 'opened']]);
  });

  test('is there again after a reload, also without a chest, and nothing is celebrated', async () => {
    look = () => ({ ready: false, last: null, treats: [treatOf('One')] });
    const page = await open();
    await vi.waitFor(() => expect(page.textsOf('app-chest-content :is(h2, .title)')).toEqual(['Your treats', 'One']));
    await pause();
    expect([page.button(), page.moments, document.activeElement]).toEqual([null, [], document.body]);
  });

  test('that fails to open says so, keeps its button, and the message stays while it waits', async () => {
    look = () => ({ ready: false, last: null, treat: 't-1' });
    tap = () => refused('invalid', 400);
    const page = await open();
    await vi.waitFor(() => expect(page.label()).toBe('Open your treat'));
    page.button()!.click();
    await vi.waitFor(() => expect(page.problem()).toMatch(/^Your treat could not open\. Try again/));
    expect(page.rooms()).toContain(page.problem());
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.asks()).toBe(2));
    await pause();
    expect([page.problem() !== undefined, page.label()]).toEqual([true, 'Open your treat']);
    look = () => ({ ready: false, last: null, treats: [treatOf('One')] }); // opened on another phone
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.problem()).toBeUndefined());
    expect([page.button(), page.moments]).toEqual([null, []]);
  });
});

describe('what earns the chest', () => {
  const again = () => document.dispatchEvent(new Event('visibilitychange'));

  test.each<[string, TodayReply, ChestState['need'], string]>([
    ['the plan', planOf(20), { kind: 'plan' }, "Today's plan opens your chest."],
    ['reviews', planOf(20, { due: 4 }), { kind: 'reviews', left: 4 }, 'To open your chest, do your 4 due reviews or finish a mock.'],
    ['more reviews than fit', planOf(12, { due: 40 }), { kind: 'reviews', left: 40 },
      'To open your chest, do your 40 due reviews or finish a mock.'],
    ['the last review', planOf(20, { due: 1 }), { kind: 'reviews', left: 1 }, 'To open your chest, do your last due review or finish a mock.'],
    ['mixed questions', planOf(20), { kind: 'mixed', left: 10 }, 'To open your chest, answer 10 mixed questions or finish a mock.'],
    ['some more of them', planOf(20), { kind: 'mixed', left: 3 }, 'To open your chest, answer 3 more mixed questions or finish a mock.'],
    ['one more, after the plan', planOf(0), { kind: 'mixed', left: 1 },
      'To open your chest, answer 1 more mixed question or finish a mock.'],
  ])('is said in its row: %s', async (_name, reply, need, row) => {
    plan = reply;
    look = () => ({ ready: false, last: null, need });
    const page = await open();
    await vi.waitFor(() => expect(page.row()).toBe(row));
    expect(page.line()).not.toContain('chest');
    expect(page.button()).toBeNull();
  });

  test.each([
    ['2027-02-27', "Today's chest is open. Tomorrow's plan opens the next one."],
    ['2027-02-28', "Today's chest is open. Due reviews or a mock open the next one."],
    ['2027-03-11', "Today's chest is open. Due reviews or a mock open the next one."],
    ['2027-03-12', "Today's chest is open. The one of tomorrow is free."],
    ['2027-03-13', "Today's chest is open."],
  ])('and once that of %s is open, what earns the next one', async (day, row) => {
    look = () => ({ ready: false, last: lastOf({ day }) });
    const page = await open();
    await vi.waitFor(() => expect(page.row()).toBe(row));
  });

  test('no review is said to wait until tomorrow before the server says what the chest needs, also if that fails', async () => {
    const short = "About 18 minutes left in today's plan.";
    const wait = `${short} The other 28 can wait until tomorrow.`;
    let arrive!: (response: Response) => void;
    plan = planOf(12, { due: 40 });
    look = () => new Promise((resolve) => (arrive = resolve));
    const page = await open();
    await vi.waitFor(() => expect(page.asks()).toBe(1));
    await pause();
    expect(page.line()).toBe(short);
    arrive(refused('invalid', 400));
    await pause();
    expect(page.line()).toBe(short);
    // Before March 1 the plan opens it, and an open chest needs nothing.
    look = () => ({ ready: false, last: null, need: { kind: 'plan' } });
    again();
    await vi.waitFor(() => expect([page.line(), page.row()]).toEqual([wait, "Today's plan opens your chest."]));
    look = () => ({ ready: false, last: lastOf() });
    again();
    await vi.waitFor(() => expect([page.line(), page.row()]).toEqual([wait, "Today's chest is open. Tomorrow's plan opens the next one."]));
  });

  test('is never said with the numbers of an older plan', async () => {
    plan = planOf(20, { due: 4 });
    look = () => ({ ready: false, last: null, need: { kind: 'reviews', left: 4 } });
    const page = await open();
    await vi.waitFor(() => expect(page.row()).toContain('your 4 due reviews'));
    plan = planOf(18, { due: 2 });
    look = () => refused('invalid', 400);
    again();
    await vi.waitFor(() => expect(page.asks()).toBe(2));
    await pause();
    expect([page.line(), page.row()]).toEqual(["About 27 minutes left in today's plan.", 'Your daily chest']);
  });

  test.each<[string, Partial<ChestState>, string]>([
    ['a chest', { ready: true }, 'Open your chest'], ['a treat', { treat: 't-1' }, 'Open your treat'],
  ])('%s that waits before the plan is done stands first, and then the plan is back', async (_name, state, label) => {
    plan = planOf(20, { due: 5 });
    look = () => ({ ready: false, last: null, ...state });
    tap = () => ({ ready: false, last: lastOf({ day: '2027-03-01' }), treats: [{ title: 'One', body: null, openedOn: '2027-03-01' }] });
    const page = await open();
    await vi.waitFor(() => expect(page.label()).toBe(label));
    expect([page.filled(), page.line()]).toEqual([[label], "About 30 minutes left in today's plan."]);
    page.button()!.click();
    await vi.waitFor(() => expect(page.filled()).toEqual(['Start 5 reviews']));
    await pause();
    // The plan isn't done, so nothing says it is.
    expect(page.moments).toEqual(['opened']);
    expect(page.element.textContent).not.toMatch(/plan is done|full day's work|Done for today/);
  });

  test('a chest that comes while her own start is running does not take the place of the button', async () => {
    plan = planOf(20);
    let arrive!: (response: Response) => void;
    look = () => new Promise((resolve) => (arrive = resolve));
    const page = await open();
    await vi.waitFor(() => expect(page.filled()).toEqual(['Practise 20 questions']));
    const fetched = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => (url === '/api/sessions' ? new Promise(() => {}) : fetched(url, init)));
    page.element.querySelector<HTMLButtonElement>('app-start-plan button')!.click();
    await vi.waitFor(() => expect(page.filled()).toEqual(['Opening…']));
    arrive(Response.json({ ready: true, last: null }));
    await pause();
    expect(page.filled()).toEqual(['Opening…']);
  });
});

describe('after the plan, while reviews are due', () => {
  const reviews = 'Start reviews (4 due)';
  const line = 'Done for today. Up to 10 reviews at a time.';
  const buttons = (page: Awaited<ReturnType<typeof open>>) => page.textsOf('app-start-plan button');
  beforeEach(() => (plan = planOf(0, { due: 4 })));

  test.each<[string, Partial<ChestState>, string]>([
    ['a chest', { ready: true }, 'Open your chest'], ['a treat', { treat: 't-1' }, 'Open your treat'],
  ])('they stand first, and %s that waits is a quiet button directly below', async (_name, state, label) => {
    look = () => ({ ready: false, last: null, ...state });
    tap = () => ({ ready: false, last: lastOf(), treats: [{ title: 'One', body: null, openedOn: '2027-01-05' }] });
    const page = await open();
    await vi.waitFor(() => expect(buttons(page)).toEqual([reviews, label]));
    const main = page.element.querySelector('app-start-plan button');
    expect([page.filled(), page.line()]).toEqual([[reviews], line]);
    expect(page.textsOf('button, a').filter((text) => text.startsWith('Start reviews'))).toHaveLength(1);
    page.button()!.focus();
    page.button()!.click();
    await vi.waitFor(() => expect(buttons(page)).toEqual([reviews]));
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'));
    expect(page.element.querySelector('app-start-plan button')).toBe(main);
    expect(page.moments).toEqual([label === 'Open your chest' ? 'planDone' : 'opened']);
  });

  test('a chest that fails to load or to open says so below both buttons, and the next tap works', async () => {
    look = () => refused('invalid', 400);
    const page = await open();
    await vi.waitFor(() => expect(buttons(page)).toEqual([reviews, 'Try again']));
    expect(page.problem()).toBe('Done for today. Your chest could not load.');
    look = () => ({ ready: true, last: null });
    tap = () => refused('invalid', 400);
    page.button()!.focus();
    page.button()!.click();
    await vi.waitFor(() => expect(buttons(page)).toEqual([reviews, 'Open your chest']));
    await vi.waitFor(() => expect(document.activeElement).toBe(page.button()));
    page.button()!.click();
    await vi.waitFor(() => expect(page.problem()).toContain('Your chest could not open.'));
    tap = () => ({ ready: false, last: lastOf() });
    page.button()!.click();
    await vi.waitFor(() => expect(page.textsOf('.title')).toEqual(['Well done']));
    expect([page.problem(), page.moments]).toEqual([undefined, ['planDone']]);
  });

  test('the chest goes to the place of the main button when the last review is done, and still opens', async () => {
    look = () => ({ ready: true, last: null });
    const page = await open();
    await vi.waitFor(() => expect(buttons(page)).toEqual([reviews, 'Open your chest']));
    plan = planOf(0);
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(buttons(page)).toEqual(['Open your chest']));
    expect(page.filled()).toEqual(['Open your chest']);
    page.button()!.click();
    await vi.waitFor(() => expect(page.moments).toEqual(['planDone']));
  });
});
