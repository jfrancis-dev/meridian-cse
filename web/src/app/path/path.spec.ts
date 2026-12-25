import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PathReply, PathTopic } from '../../../../shared/path';
import { routes } from '../app.routes';
import { Session } from '../session';
import { pathEntry } from './entry';

const topic = (name: string, change: Partial<PathTopic>): PathTopic => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name, live: 100, answers: 12, boss: 'closed', lesson: null, open: null, ...change,
});
const lesson = { slug: 'exact-sentence', title: 'Make the sentence exact' };
const open = (id: string, answered: number) => ({ boss: 'open' as const, open: { id, answered, total: 10 } });
const full: PathReply = {
  next: 'errors',
  subtests: [
    {
      id: 'verbal', name: 'Verbal Ability',
      topics: [
        topic('Meaning', { lesson }), topic('Sentences', { lesson, answers: 20 }), topic('Reading', {}), topic('Errors', { boss: 'ready', answers: 31 }),
      ],
    },
    {
      id: 'analytical', name: 'Analytical Ability',
      topics: [
        topic('Logic', open('b-1', 4)), topic('Analogy', open('b-2', 10)), topic('Data', { boss: 'waiting' }), topic('Numbers', { boss: 'beaten' }),
        topic('Rights', { boss: 'none', live: 9 }), topic('Law', { boss: 'beaten', live: 0 }),
      ],
    },
  ],
};
const refused = () => Response.json({ error: 'unavailable', requestId: 'r-1' }, { status: 503 });

let reply: () => Response | Promise<Response>;
let start: () => Response | Promise<Response>;
let asked: string[];
let sent: { id: string }[];

beforeEach(() => {
  [asked, sent] = [[], []];
  reply = () => Response.json(full);
  start = () => new Promise(() => {});
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding()), ...pathEntry] });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    if (url === '/api/sessions') {
      sent.push(JSON.parse(init!.body as string));
      return start();
    }
    asked.push(url);
    return reply();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
async function show(url = '/path') {
  const harness = await RouterTestingHarness.create();
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await harness.navigateByUrl(url);
  const all = (selector: string, root: Element = element) => [...root.querySelectorAll<HTMLElement>(selector)];
  const button = (name: string) => all('button').find((b) => text(b) === name)!;
  const filled = () => all('main button:not(.quiet), a.main').map(text);
  return { element, all, button, filled };
}
async function loaded() {
  const page = await show();
  await vi.waitFor(() => expect(page.element.querySelector('li')).not.toBeNull());
  return page;
}

test('each topic has one next step and one line about its boss, and only the next one is filled', async () => {
  const page = await loaded();
  expect(asked).toEqual(['/api/path']);
  expect(page.all('h2').map(text)).toEqual(['Verbal Ability', 'Analytical Ability']);
  const seen = page.all('ol > li').map((li) => {
    const controls = page.all('a, button', li);
    expect(controls.length).toBeLessThanOrEqual(1);
    expect(li.querySelector('.node')!.getAttribute('aria-hidden')).toBe('true');
    return [text(li.querySelector('.node')), text(li.querySelector('h3')), text(controls[0]), controls[0]?.getAttribute('href'), text(li.querySelector('p'))];
  });
  expect(seen).toEqual([
    ['1', 'Meaning', 'Lesson: Make the sentence exact', '/lessons/exact-sentence', 'The boss comes after this lesson and 20 answers (12 so far).'],
    ['2', 'Sentences', 'Lesson: Make the sentence exact', '/lessons/exact-sentence', 'The boss comes after this lesson.'],
    ['3', 'Reading', 'Practise Reading', null, 'The boss comes after 20 answers (12 so far).'],
    ['4', 'Errors', 'Meet the Errors boss', null, '10 questions, and 8 right answers win. No clock, and losing costs nothing.'],
    ['1', 'Logic', 'Continue the Logic boss (4 of 10 answered)', '/practice/b-1', '8 right answers win. Take your time.'],
    ['2', 'Analogy', 'See how it went', '/practice/b-2', '8 right answers win. Take your time.'],
    ['3', 'Data', 'Practise Data', null, 'You can meet the boss again tomorrow.'],
    ['✓', 'Numbers', 'Practise Numbers', null, '✓ Boss beaten'],
    ['5', 'Rights', 'Practise Rights', null, 'There are not enough questions for a boss yet.'],
    ['✓', 'Law', undefined, undefined, '✓ Boss beaten'],
  ]);
  expect(page.all('.lit').map((node) => text(node.closest('li')!.querySelector('h3')))).toEqual(['Numbers', 'Law']);
  expect(page.all('.gold').map(text)).toEqual(['✓ Boss beaten', '✓ Boss beaten']);
  expect(page.filled()).toEqual(['Meet the Errors boss']);
  expect(page.element.textContent).not.toMatch(/%|right of|of your last/);
});

test.each([
  ['meaning', ['Lesson: Make the sentence exact']], ['logic', ['Continue the Logic boss (4 of 10 answered)']],
  ['reading', ['Practise Reading']], [null, []],
])('with %s as the next topic, the filled controls are %j', async (next, filled) => {
  reply = () => Response.json({ ...full, next });
  expect((await loaded()).filled()).toEqual(filled);
});

test('a double tap starts one boss, and opens the one that the server returns', async () => {
  let answer!: (response: Response) => void;
  start = () => new Promise((resolve) => (answer = resolve));
  const page = await loaded();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const meet = page.button('Meet the Errors boss');
  meet.click();
  meet.click();
  await vi.waitFor(() => expect(sent).toEqual([{ id: expect.any(String), kind: 'boss', topic: 'errors', count: 10 }]));
  answer(Response.json({ id: 'b-9' }));
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/practice', 'b-9']));
  expect(sent).toHaveLength(1);
});

test('a practice asks for the topic, and a start that failed says so in the place of the line, with the code last', async () => {
  start = refused;
  const page = await loaded();
  const tap = () => page.button('Practise Numbers').click();
  const room = page.button('Practise Numbers').closest('li')!.querySelector<HTMLElement>('app-practise-topic > .room')!;
  tap();
  await vi.waitFor(() => expect(text(room.querySelector('[role=alert]'))).toContain('Something went wrong'));
  // It has the room of this very text. The number of letters doesn't tell how many lines a text needs.
  expect([...room.querySelectorAll<HTMLElement>('[data-longest]')].map((e) => e.dataset['longest'])).toContain(text(room));
  expect(text(page.element.querySelector('main')!.lastElementChild)).toBe('If it keeps happening, send this code: r-1');
  tap();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]).toMatchObject({ kind: 'practice', topic: 'numbers', count: 10 });
});

test('before the reply there is only the way back, and after a failure "Try again" loads the Path', async () => {
  reply = refused;
  vi.useFakeTimers();
  const page = await show();
  const controls = () => page.all('main :is(a, button)').map(text);
  expect(text(page.element.querySelector('[role=status]'))).toBe('Getting things ready…');
  expect(controls()).toEqual(['Back to Today']);
  expect(document.activeElement).toBe(page.element.querySelector('h1'));
  await vi.advanceTimersByTimeAsync(1100);
  expect(page.element.querySelector('[role=alert]')).not.toBeNull();
  expect(controls()).toEqual(['Back to Today', 'Try again']);
  reply = () => Response.json(full);
  page.button('Try again').click();
  expect(document.activeElement).toBe(page.element.querySelector('h1'));
  await vi.advanceTimersByTimeAsync(100);
  expect(page.element.querySelector('[role=alert]')).toBeNull();
  expect(page.all('li')).toHaveLength(10);
});

test('Today has a tile for it, which asks for nothing', async () => {
  await TestBed.inject(Session).load();
  const page = await show('/');
  expect(text(page.element.querySelector('a.tile[href="/path"]'))).toBe('Path');
  expect(asked).toEqual([]);
});
