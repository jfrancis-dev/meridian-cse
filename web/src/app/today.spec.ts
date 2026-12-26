import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Session } from './session';
import { Today } from './today';
import { TODAY_ENTRY } from './today-entries';

@Component({ template: `<a class="tile" href="/one">A module</a>` })
class Entry {}

const replyOf = (due: number, more = {}) => async () =>
  Response.json({ open: { id: 'p-1', answered: 3, total: 10 }, due, plan: { size: 20, left: 20, lessonDone: true }, ...more });
const doneWith = (due: number, more = {}) => replyOf(due, { plan: { size: 20, left: 0, lessonDone: true }, ...more });
const refused = async () => Response.json({ error: 'invalid', requestId: 'r-1' }, { status: 400 });

/** Answers everything else that Today asks for. */
let others: (url: string) => Response | Promise<Response>;
beforeEach(() => (others = () => Response.json({ lessons: [] })));

async function open(today: () => Promise<Response>, providers: Provider[] = []) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me')
      return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    return url === '/api/today' ? today() : others(url);
  });
  TestBed.configureTestingModule({ providers: [provideRouter([]), ...providers] });
  await TestBed.inject(Session).load();
  const fixture = TestBed.createComponent(Today);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const textsOf = (selector: string) => [...element.querySelectorAll(selector)].map((e) => e.textContent!.trim());
  return {
    element, textsOf, asked, close: () => fixture.destroy(),
    filled: () => textsOf('button:not(.quiet)'),
    /** What stands on Today, from top to bottom. */
    all: () => textsOf('.halves :is(button, a)'),
    counts: () => asked.filter((url) => url === '/api/today').length,
  };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const tiles = ['Choose a topic', 'Mistake Notebook'];
const goOn = 'Continue your practice (3 of 10 answered)';

describe('Today has one filled button', () => {
  test('the next part of the plan, and then "Mixed practice"', async () => {
    const page = await open(replyOf(0));
    await vi.waitFor(() => expect(page.all()).toEqual([goOn, 'Mixed practice', ...tiles]));
    expect(page.filled()).toEqual([goOn]);
  });

  test('the reviews once they are due: what stood there is still the same, and the rest comes below', async () => {
    let reply!: (response: Response) => void;
    const { filled, element, all } = await open(() => new Promise((resolve) => (reply = resolve)));
    expect(filled()).toEqual(["Start today's plan"]); // no reply yet
    const before = [...element.querySelectorAll('.halves :is(button, a)')];
    reply(await replyOf(5)());
    await vi.waitFor(() => expect(filled()).toEqual(['Start 5 reviews']));
    expect(all()).toEqual(['Start 5 reviews', 'Mixed practice', ...tiles, goOn]);
    expect([...element.querySelectorAll('.halves :is(button, a)')].slice(0, 4)).toEqual(before);
  });

  test('the plan if the reply fails, and "Mixed practice" works', async () => {
    const { filled, element, all, textsOf } = await open(refused);
    await vi.waitFor(() => expect(textsOf('[role=status]')[0]).toContain("doesn't know if reviews are due"));
    expect(filled()).toEqual(["Start today's plan"]);
    expect(all()).toEqual(["Start today's plan", 'Mixed practice', ...tiles]);
    expect(textsOf('.code')).toEqual(['If it keeps happening, send this code: r-1']);
    const fetched = vi.spyOn(globalThis, 'fetch');
    element.querySelector<HTMLButtonElement>('app-start-practice button')!.click();
    await vi.waitFor(() => expect(fetched.mock.calls.map(([url]) => url)).toContain('/api/sessions'));
    const [, init] = fetched.mock.calls.find(([url]) => url === '/api/sessions')!;
    expect(JSON.parse(init!.body as string)).toMatchObject({ kind: 'practice', count: 10 });
  });

  test('the reviews that are still due after the plan, at the top and nowhere else', async () => {
    const page = await open(doneWith(3));
    await vi.waitFor(() => expect(page.filled()).toEqual(['Start reviews (3 due)']));
    expect(page.textsOf('.done')).toEqual([]);
    expect(page.all()).toEqual(['Start reviews (3 due)', 'Mixed practice', ...tiles, goOn]);
    for (const [button, wanted] of [['Mixed practice', { kind: 'practice', count: 10 }], ['Start reviews (3 due)', { kind: 'review', count: 10 }]] as const) {
      const fetched = vi.spyOn(globalThis, 'fetch');
      [...page.element.querySelectorAll('button')].find((b) => b.textContent!.trim() === button)!.click();
      const start = () => fetched.mock.calls.find(([url]) => url === '/api/sessions');
      await vi.waitFor(() => expect(start()).toBeDefined());
      expect(JSON.parse(start()![1]!.body as string)).toMatchObject(wanted);
      await vi.waitFor(() => expect(page.textsOf('button')).not.toContain('Opening…'));
      fetched.mockRestore();
    }
  });

  test('a failed "Take the starting test" says so in a room that was there before, and its code stands last', async () => {
    const [name, error, reason] = ['Take the starting test (40 questions)', 'unavailable', 'Something went wrong'];
    const page = await open(doneWith(3, { diagnostic: null }));
    await vi.waitFor(() => expect(page.textsOf('.more button')).toHaveLength(1));
    const button = [...page.element.querySelectorAll<HTMLButtonElement>('.more button')].find((b) => b.textContent!.includes(name))!;
    const block = button.closest('.more > div')!;
    const texts = [...block.querySelectorAll<HTMLElement>('.room > .bold[data-longest]')].map((e) => e.dataset['longest']!);
    expect(texts.some((text) => text.startsWith(reason))).toBe(true);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ error, requestId: 'r-9' }, { status: 503 }));
    button.click();
    await vi.waitFor(() => expect(block.querySelector('[role=alert]')?.textContent).toContain(reason));
    expect(block.querySelector('[role=alert]')!.parentElement!.matches('app-room')).toBe(true);
    expect(page.textsOf('.code')).toEqual(['If it keeps happening, send this code: r-9']);
    expect(page.element.querySelector('.more > :last-child')!.textContent).toContain('r-9');
    expect(block.textContent).not.toContain('r-9');
  });

  test('and no reviews after the plan if none are due', async () => {
    const page = await open(doneWith(0, { open: null }));
    await vi.waitFor(() => expect(page.textsOf('.done')).toHaveLength(1));
    expect(page.all()).toEqual(['Mixed practice', ...tiles]);
  });
});

test('a choice of minutes that is not saved leaves its code at the end of the page', async () => {
  const page = await open(replyOf(0, { open: null }));
  const checked = () => page.element.querySelector<HTMLInputElement>('app-daily-minutes input:checked')?.value;
  await vi.waitFor(() => expect(checked()).toBe('30'));
  const answer = globalThis.fetch;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
    init?.method === 'PATCH' ? Response.json({ error: 'invalid', requestId: 'r-7' }, { status: 400 }) : answer(url, init));
  page.element.querySelector<HTMLInputElement>('app-daily-minutes input[value="45"]')!.click();
  await vi.waitFor(() => expect(page.textsOf('app-daily-minutes [role=alert]')).toHaveLength(1));
  expect(page.element.querySelector('main > :last-child > :last-child')!.textContent).toBe('If it keeps happening, send this code: r-7');
  expect(page.counts()).toBe(1);
});

test('the entries of the modules stand among the tiles, and without any the tiles are complete', async () => {
  const { textsOf, element } = await open(replyOf(0), [{ provide: TODAY_ENTRY, multi: true, useValue: { component: Entry } }]);
  expect(textsOf('.tiles a.tile')).toEqual(['Choose a topic', 'Mistake Notebook', 'A module']);
  expect(element.querySelector('.tiles')!.children).toHaveLength(3);
  TestBed.resetTestingModule();
  const without = await open(replyOf(0));
  expect(without.textsOf('.tiles a.tile')).toEqual(['Choose a topic', 'Mistake Notebook']);
  expect(without.element.querySelector('.tiles')!.children).toHaveLength(2);
});

describe('the plan', () => {
  const lessonLeft = { open: null, plan: { size: 20, left: 20, lessonDone: false } };

  const lesson = { label: 'Lesson: One', link: '/lessons/one', minutes: 7 };
  /** A module that offers a lesson, or can't. It has nothing on Today. */
  const lessonsWith = (next: () => Promise<typeof lesson>) => [{ provide: TODAY_ENTRY, multi: true, useValue: { next } }];

  test('asks for the lesson only when it can be its turn', async () => {
    const next = vi.fn(async () => lesson);
    const page = await open(replyOf(0, lessonLeft), lessonsWith(next));
    await vi.waitFor(() => expect(page.filled()).toEqual(['Lesson: One']));
    expect(next).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    const reviews = await open(replyOf(5, lessonLeft), lessonsWith(next));
    await vi.waitFor(() => expect(reviews.filled()).toEqual(['Start 5 reviews']));
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('goes on without the lesson if there is no module for it or it fails', async () => {
    const without = await open(replyOf(0, lessonLeft));
    await vi.waitFor(() => expect(without.filled()).toEqual(['Practise 20 questions']));
    TestBed.resetTestingModule();
    const failing = await open(replyOf(0, lessonLeft), lessonsWith(async () => Promise.reject(new Error('no lessons'))));
    await vi.waitFor(() => expect(failing.filled()).toEqual(['Practise 20 questions']));
    expect(failing.element.querySelector('[role=alert], .code')).toBeNull();
  });

  test('is loaded again when she comes back to the tab, and the old one stays until then', async () => {
    let reply = replyOf(5);
    const page = await open(() => reply());
    await vi.waitFor(() => expect(page.filled()).toEqual(['Start 5 reviews']));
    let arrive!: (response: Response) => void;
    reply = () => new Promise((resolve) => (arrive = resolve));
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(page.counts()).toBe(1);
    state.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.counts()).toBe(2));
    expect(page.filled()).toEqual(['Start 5 reviews']);
    arrive(await replyOf(9)());
    await vi.waitFor(() => expect(page.filled()).toEqual(['Start 9 reviews']));
    page.close();
    document.dispatchEvent(new Event('visibilitychange'));
    expect(page.counts()).toBe(2);
  });

  test('keeps what stands below if a later load fails, so that nothing moves', async () => {
    let reply: () => Promise<Response> = replyOf(5, { diagnostic: null });
    const page = await open(() => reply());
    await vi.waitFor(() => expect(page.textsOf('.more :is(button, a)')).toHaveLength(2));
    const before = [...page.element.querySelectorAll('.more :is(button, a)')];
    reply = refused;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.filled()).toEqual(["Start today's plan"]));
    expect([...page.element.querySelectorAll('.more :is(button, a)')]).toEqual(before);
    expect(page.element.querySelector('.more')!.lastElementChild!.textContent).toContain('r-1');
  });

  test('a module sends what it keeps with every load, and what was saved counts at once', async () => {
    let lessonDone = false;
    let save!: (saved: boolean) => void;
    const sendUnsent = vi.fn(() => new Promise<boolean>((resolve) => (save = resolve)));
    const next = vi.fn(async () => lesson);
    const today = () => replyOf(0, { open: null, plan: { size: 20, left: lessonDone ? 15 : 20, lessonDone } })();
    const page = await open(today, [{ provide: TODAY_ENTRY, multi: true, useValue: { next, sendUnsent } }]);
    await vi.waitFor(() => expect(page.counts()).toBe(1));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(page.filled()).toEqual(["Start today's plan"]); // no second lesson while the first is on its way
    lessonDone = true;
    sendUnsent.mockResolvedValue(false);
    save(true);
    await vi.waitFor(() => expect(page.filled()).toEqual(['Practise 15 questions']));
    expect(next).not.toHaveBeenCalled();
    expect([page.counts(), sendUnsent.mock.calls.length]).toEqual([2, 2]);
  });

  test('only the newest load counts', async () => {
    const arrive: ((response: Response) => void)[] = [];
    const page = await open(() => new Promise((resolve) => arrive.push(resolve)));
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(arrive).toHaveLength(2));
    arrive[1]!(await replyOf(4)());
    await vi.waitFor(() => expect(page.filled()).toEqual(['Start 4 reviews']));
    arrive[0]!(await replyOf(5)());
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(page.filled()).toEqual(['Start 4 reviews']);
  });

  test('a kept answer that is sent finishes it, without leaving Today', async () => {
    localStorage.setItem('unsent:s-1', JSON.stringify({ id: 'a-1', questionId: 'q-1', chosen: 1, ms: 5 }));
    let save!: () => void;
    let saved = false;
    others = () => new Promise((resolve) => (save = () => ((saved = true), resolve(Response.json({ xp: 10 })))));
    const lastOne = replyOf(0, { open: null, plan: { size: 20, left: 1, lessonDone: true } });
    const page = await open(() => (saved ? doneWith(0)() : lastOne()));
    await vi.waitFor(() => expect(page.filled()).toEqual(['Practise 1 question']));
    save();
    await vi.waitFor(() => expect(page.textsOf('.done')).toEqual(['Done for today']));
    expect(localStorage).toHaveLength(0);
    expect(page.counts()).toBe(2);
  });
});

describe('a boss', () => {
  const boss = { id: 'b-1', answered: 3, total: 10, topic: 'Word analogy' };

  test.each([
    [boss, 'Continue the Word analogy boss (3 of 10 answered)'], [{ ...boss, answered: 10 }, 'See how it went: Word analogy boss'],
  ])('that is not finished is a link below, before and after the plan', async (boss, text) => {
    for (const reply of [replyOf(5, { boss }), doneWith(0, { boss })]) {
      const page = await open(reply);
      await vi.waitFor(() => expect(page.element.querySelector('.more a[href="/practice/b-1"]')?.textContent!.trim()).toBe(text));
      expect(page.filled()).not.toContain(text);
      TestBed.resetTestingModule();
    }
  });

  test('is not there if none is open', async () => {
    const page = await open(replyOf(5, { boss: null }));
    await vi.waitFor(() => expect(page.all()).toContain(goOn));
    expect(page.element.textContent).not.toMatch(/boss/);
  });
});

describe('the starting test', () => {
  const offer = 'Take the starting test (40 questions)';
  const reviews = 'Start 5 reviews';

  test('is offered below the tiles while something else comes first, by a quiet button', async () => {
    const page = await open(replyOf(5, { diagnostic: null }));
    await vi.waitFor(() => expect(page.all()).toEqual([reviews, 'Mixed practice', ...tiles, goOn, offer]));
    expect(page.filled()).toEqual([reviews]);
    expect(page.element.textContent).toContain('It takes about an hour. You can stop at any time and continue later.');
  });

  test('is a link to continue while it is open', async () => {
    const page = await open(replyOf(5, { diagnostic: { id: 'd-1', answered: 12, total: 40, finished: false } }));
    await vi.waitFor(() => expect(page.all().at(-1)).toBe('Continue the starting test (12 of 40 answered)'));
    expect(page.element.querySelector('a[href="/practice/d-1"]')).not.toBeNull();
    expect(page.filled()).toEqual([reviews]);
    expect(page.element.textContent).not.toContain('about an hour');
  });

  test.each([
    ['never started', null, 'Take the starting test'],
    ['open', { id: 'd-1', answered: 12, total: 40, finished: false }, 'Continue the starting test (12 of 40 answered)'],
  ])('is there once if it is the next part (%s)', async (_name, diagnostic, label) => {
    const page = await open(replyOf(0, { diagnostic }));
    await vi.waitFor(() => expect(page.all()).toEqual([label, 'Mixed practice', ...tiles, goOn]));
  });

  test.each([
    ['is finished', { diagnostic: { id: 'd-1', answered: 40, total: 40, finished: true } }], ['is missing in the reply', {}],
  ])('shows nothing if it %s', async (_name, more) => {
    const page = await open(replyOf(5, more));
    await vi.waitFor(() => expect(page.all()).toEqual([reviews, 'Mixed practice', ...tiles, goOn]));
    expect(page.element.textContent).not.toContain('starting test');
  });

  test('shows nothing without a reply', async () => {
    const page = await open(refused);
    expect(page.element.textContent).not.toContain('starting test');
  });
});
