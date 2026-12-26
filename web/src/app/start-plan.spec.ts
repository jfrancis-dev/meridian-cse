// The main button of Today: what it says and what a tap starts, for each part of the plan.
import { Component, type Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { NewSession, Today as TodayReply } from '../../../shared/quiz';
import { Session } from './session';
import { Today } from './today';
import { TODAY_ENTRY, type TodayEntry } from './today-entries';

@Component({ template: 'Another screen' })
class Other {}

const finished = { id: 'd-1', answered: 40, total: 40, finished: true };
const replyOf = (left: number, more: Partial<TodayReply> = {}): TodayReply => ({
  open: null, due: 0, diagnostic: finished, plan: { size: 20, left, lessonDone: true }, ...more,
});
const lesson = { label: 'Lesson: Must it be true?', link: '/lessons/must-be-true', minutes: 7, started: false };
const withLesson: Provider = { provide: TODAY_ENTRY, multi: true, useValue: { next: async () => lesson } satisfies TodayEntry };
const refused = (error: string, status: number) => Response.json({ error, requestId: 'r-1' }, { status });

type Reply = () => Response | Promise<Response>;
let started: NewSession[];
/** Answers a start of a session. The starting test comes back as the one she already has. */
let start: Reply;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function open(today: Reply, providers: Provider[] = []) {
  started = [];
  start = () => Response.json({ id: 'd-9' });
  let asked = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return asked++, today();
    expect(url).toBe('/api/sessions');
    started.push(JSON.parse(init!.body as string));
    return start();
  });
  const routes = [{ path: '', component: Today }, { path: '**', component: Other }];
  TestBed.configureTestingModule({ providers: [provideRouter(routes), ...providers] });
  await TestBed.inject(Session).load();
  const harness = await RouterTestingHarness.create('/');
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  return {
    element,
    main: () => element.querySelector<HTMLButtonElement>('app-start-plan button'),
    label: () => element.querySelector('app-start-plan button')?.textContent!.trim(),
    line: () => element.querySelector('app-start-plan [role=status]')!.textContent!.trim(),
    /** The bold texts that have a room in the place of the line. */
    rooms: () => [...element.querySelectorAll<HTMLElement>('app-start-plan .room > .bold[data-longest]')].map((e) => e.dataset['longest']),
    filled: () => element.querySelectorAll('button:not(.quiet)').length,
    url: () => TestBed.inject(Router).url,
    asked: () => asked,
  };
}
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

interface Case {
  reply: TodayReply;
  label: string;
  line: string;
  /** What a tap sends, or nothing if it only opens an address. */
  sends?: Omit<NewSession, 'id'>;
  /** The address it opens. Without it, that of the session it sent. */
  opens?: string;
}
const cases: Record<string, Case> = {
  'some reviews': {
    reply: replyOf(20, { due: 12 }), label: 'Start 12 reviews', line: "About 30 minutes left in today's plan.",
    sends: { kind: 'review', count: 12 },
  },
  'one review': {
    reply: replyOf(20, { due: 1 }), label: 'Start 1 review', line: "About 30 minutes left in today's plan.",
    sends: { kind: 'review', count: 1 },
  },
  'more reviews than fit': {
    reply: replyOf(12, { due: 40 }), label: 'Start 12 reviews',
    line: "About 18 minutes left in today's plan. The other 28 can wait until tomorrow.", sends: { kind: 'review', count: 12 },
  },
  'one review more than fits': {
    reply: replyOf(1, { due: 2 }), label: 'Start 1 review',
    line: "About 2 minutes left in today's plan. The other one can wait until tomorrow.", sends: { kind: 'review', count: 1 },
  },
  'the starting test': {
    reply: replyOf(20, { diagnostic: null }), label: 'Take the starting test',
    line: 'The starting test has 40 questions and takes about 60 minutes. You can stop at any time and continue later.',
    sends: { kind: 'diagnostic', count: 40 }, opens: '/practice/d-9',
  },
  'an open starting test': {
    reply: replyOf(8, { diagnostic: { ...finished, answered: 12, finished: false } }),
    label: 'Continue the starting test (12 of 40 answered)', line: 'About 42 minutes left in the starting test.', opens: '/practice/d-1',
  },
  'a lesson': {
    reply: replyOf(20, { plan: { size: 20, left: 20, lessonDone: false } }), label: 'Lesson: Must it be true?',
    line: "About 30 minutes left in today's plan.", opens: '/lessons/must-be-true',
  },
  'an open practice': {
    reply: replyOf(7, { open: { id: 'p-1', answered: 3, total: 10 } }), label: 'Continue your practice (3 of 10 answered)',
    line: "About 11 minutes left in today's plan.", opens: '/practice/p-1',
  },
  'a practice': {
    reply: replyOf(8), label: 'Practise 8 questions', line: "About 12 minutes left in today's plan.", sends: { kind: 'practice', count: 8 },
  },
  'reviews after the plan': {
    reply: replyOf(0, { due: 12 }), label: 'Start reviews (12 due)', line: 'Done for today. Up to 10 reviews at a time.',
    sends: { kind: 'review', count: 10 },
  },
  'a practice of one': {
    reply: replyOf(1), label: 'Practise 1 question', line: "About 2 minutes left in today's plan.", sends: { kind: 'practice', count: 1 },
  },
};

describe.each(Object.entries(cases))('%s', (_name, { reply, label, line, sends, opens }) => {
  const isStarted = async (page: Awaited<ReturnType<typeof open>>) => {
    await vi.waitFor(() => expect(page.element.textContent).toContain('Another screen'));
    await pause();
    expect(started).toEqual(sends ? [{ id: expect.any(String), ...sends }] : []);
    expect(page.url()).toBe(opens ?? `/practice/${started[0]!.id}`);
  };

  test('says what it is, and two taps start it once', async () => {
    const page = await open(() => Response.json(reply), [withLesson]);
    await vi.waitFor(() => expect(page.label()).toBe(label));
    expect(page.line()).toBe(line);
    expect(page.filled()).toBe(1);
    page.main()!.click();
    page.main()!.click();
    await isStarted(page);
  });

  test('a tap before the reply is not lost, and starts it once', async () => {
    let arrive!: (response: Response) => void;
    const page = await open(() => new Promise((resolve) => (arrive = resolve)), [withLesson]);
    const main = page.main()!;
    expect([page.label(), page.line(), page.filled()]).toEqual(["Start today's plan", 'Getting things ready…', 1]);
    main.click();
    main.click();
    await vi.waitFor(() => expect(page.label()).toBe('Opening…'));
    expect(main.getAttribute('aria-disabled')).toBe('true');
    expect(started).toEqual([]);
    expect(page.main()).toBe(main);
    arrive(Response.json(reply));
    await isStarted(page);
  });
});

test('it stays the same element when the reply comes', async () => {
  let arrive!: (response: Response) => void;
  const page = await open(() => new Promise((resolve) => (arrive = resolve)));
  const main = page.main();
  arrive(Response.json(replyOf(20, { due: 5 })));
  await vi.waitFor(() => expect(page.label()).toBe('Start 5 reviews'));
  expect(page.main()).toBe(main);
});

test('after a tap she may leave: the reply then starts nothing', async () => {
  let arrive!: (response: Response) => void;
  const page = await open(() => new Promise((resolve) => (arrive = resolve)));
  page.main()!.click();
  await TestBed.inject(Router).navigateByUrl('/somewhere');
  arrive(Response.json(replyOf(20)));
  await pause();
  expect([started, page.url()]).toEqual([[], '/somewhere']);
  // And the next Today starts as usual.
  await TestBed.inject(Router).navigateByUrl('/');
  arrive(Response.json(replyOf(20)));
  await vi.waitFor(() => expect(page.label()).toBe('Practise 20 questions'));
});

describe('done', () => {
  test('if the reviews after the plan were done meanwhile, it says so and is done', async () => {
    let due = 3;
    const page = await open(() => Response.json(replyOf(0, { due })));
    await vi.waitFor(() => expect(page.label()).toBe('Start reviews (3 due)'));
    start = () => refused('not_found', 404);
    due = 0;
    page.main()!.click();
    await vi.waitFor(() => expect(page.element.querySelector('.done')).not.toBeNull());
    expect(page.element.querySelector('[role=alert]')!.textContent).toBe('There is nothing to review here any more.');
    expect(page.element.querySelector('.code')).toBeNull();
  });

  test('is a text, without a filled button, and takes the focus if the button had it', async () => {
    let left = 1;
    const page = await open(() => Response.json(replyOf(left)));
    await vi.waitFor(() => expect(page.label()).toBe('Practise 1 question'));
    page.main()!.focus();
    left = 0;
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(page.main()).toBeNull());
    const done = page.element.querySelector('.done')!;
    expect(done.textContent).toBe('Done for today');
    expect(page.line()).toBe('More practice is here if you want it.');
    expect(page.filled()).toBe(0);
    await vi.waitFor(() => expect(document.activeElement).toBe(done));
  });

  test('takes no focus that was elsewhere, and a tap before the reply starts nothing', async () => {
    let arrive!: (response: Response) => void;
    const page = await open(() => new Promise((resolve) => (arrive = resolve)));
    page.main()!.click(); // a click by script gives no focus
    arrive(Response.json(replyOf(0)));
    await vi.waitFor(() => expect(page.element.querySelector('.done')).not.toBeNull());
    await pause();
    expect(document.activeElement).toBe(document.body);
    expect([started, page.url()]).toEqual([[], '/']);
    const mixed = page.element.querySelector<HTMLButtonElement>('app-start-practice button')!;
    expect(mixed.getAttribute('aria-disabled')).toBe('false');
  });
});

test('if the plan fails twice it says so, and the button loads again and then starts the right part', async () => {
  let works = false;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  const page = await open(() => (works ? Response.json(replyOf(20, { due: 5 })) : refused('unavailable', 503)));
  const main = page.main()!;
  await vi.advanceTimersByTimeAsync(1100);
  await vi.waitFor(() => expect(page.line()).toBe(
    "Your plan could not load, so this page doesn't know if reviews are due. Try the button again, or start a mixed practice.",
  ));
  expect([page.asked(), page.label(), page.filled()]).toEqual([2, "Start today's plan", 1]);
  expect(page.element.querySelector('.code')!.textContent).toContain('r-1');

  main.click(); // and it fails again
  await vi.advanceTimersByTimeAsync(1100);
  await vi.waitFor(() => expect(page.line()).toContain('could not load'));
  await vi.waitFor(() => expect(page.label()).toBe("Start today's plan"));
  expect([page.asked(), started]).toEqual([4, []]);

  works = true;
  expect(page.main()).toBe(main);
  main.click();
  main.click();
  await vi.waitFor(() => expect(page.element.textContent).toContain('Another screen'));
  expect(started).toEqual([{ id: expect.any(String), kind: 'review', count: 5 }]);
});

test('a start that fails says so, and the next try sends the same id', async () => {
  const page = await open(() => Response.json(replyOf(8)));
  await vi.waitFor(() => expect(page.label()).toBe('Practise 8 questions'));
  start = () => refused('unavailable', 503);
  page.main()!.click();
  await vi.waitFor(() => expect(page.element.querySelector('[role=alert]')?.textContent).toContain('Something went wrong'));
  expect(page.element.querySelector('[role=alert]')!.parentElement).toBe(page.element.querySelector('app-start-plan [role=status]')!.parentElement);
  expect(page.line()).toBe(''); // the message has its place
  expect(page.rooms()).toContain(page.element.querySelector('[role=alert]')!.textContent);
  expect(page.element.querySelector('.more .code')!.textContent).toContain('r-1');
  expect(page.label()).toBe('Practise 8 questions');
  start = () => Response.json({ id: 'any' });
  page.main()!.click();
  await vi.waitFor(() => expect(page.element.textContent).toContain('Another screen'));
  expect(started).toHaveLength(2);
  expect(started[1]).toEqual(started[0]);
});

test('if the last review was done meanwhile, it says so and offers the next part', async () => {
  let due = 1;
  const page = await open(() => Response.json(replyOf(8, { due })));
  await vi.waitFor(() => expect(page.label()).toBe('Start 1 review'));
  start = () => refused('not_found', 404);
  due = 0;
  page.main()!.click();
  await vi.waitFor(() => expect(page.label()).toBe('Practise 8 questions'));
  expect(page.element.querySelector('[role=alert]')!.textContent).toBe('There is nothing to review here any more.');
  expect(page.rooms()).toContain('There is nothing to review here any more.');
  expect(page.url()).toBe('/');
});

test('a mixed practice that fails says so in the same room, and the next try of any button clears it', async () => {
  const page = await open(() => Response.json(replyOf(8)));
  await vi.waitFor(() => expect(page.label()).toBe('Practise 8 questions'));
  const mixed = page.element.querySelector<HTMLButtonElement>('app-start-practice button')!;
  const alerts = () => [...page.element.querySelectorAll('[role=alert]')];
  start = () => refused('unavailable', 503);
  mixed.click();
  await vi.waitFor(() => expect(alerts()).toHaveLength(1));
  expect(alerts()[0]!.closest('app-start-plan')).not.toBeNull();
  expect(page.element.querySelector('.more .code')!.textContent).toContain('r-1');
  start = () => new Promise(() => {});
  page.main()!.click();
  await vi.waitFor(() => expect(page.label()).toBe('Opening…'));
  expect(alerts()).toEqual([]);
});

describe('a reply that never comes', () => {
  const mixedOf = (page: { element: HTMLElement }) => page.element.querySelector<HTMLButtonElement>('app-start-practice button')!;

  test('of a lesson: two taps start one practice after 10 seconds at most', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const stuck: Provider = { provide: TODAY_ENTRY, multi: true, useValue: { sendUnsent: () => new Promise<boolean>(() => {}), next: async () => lesson } satisfies TodayEntry };
    const page = await open(() => Response.json(replyOf(20, { plan: { size: 20, left: 20, lessonDone: false } })), [stuck]);
    page.main()!.click();
    page.main()!.click();
    await vi.waitFor(() => expect(page.label()).toBe('Opening…'));
    await vi.advanceTimersByTimeAsync(10_000);
    await vi.waitFor(() => expect(page.element.textContent).toContain('Another screen'));
    expect(started).toEqual([{ id: expect.any(String), kind: 'practice', count: 20 }]);
  });

  test('of the plan: after 10 seconds it says so, and both buttons work', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = await open(() => new Promise(() => {}));
    page.main()!.click();
    await vi.waitFor(() => expect(page.label()).toBe('Opening…'));
    expect(mixedOf(page).getAttribute('aria-disabled')).toBe('true');
    await vi.advanceTimersByTimeAsync(10_100);
    await vi.waitFor(() => expect(page.label()).toBe("Start today's plan"));
    expect(page.element.querySelector('[role=alert]')!.textContent).toContain('Could not reach the app');
    expect([page.main()!.getAttribute('aria-disabled'), mixedOf(page).getAttribute('aria-disabled')]).toEqual(['false', 'false']);
    mixedOf(page).click();
    await vi.waitFor(() => expect(page.element.textContent).toContain('Another screen'));
    expect(started).toEqual([{ id: expect.any(String), kind: 'practice', count: 10 }]);
  });
});
