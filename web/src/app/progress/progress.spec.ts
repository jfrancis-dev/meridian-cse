import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { Counted, Progress, TopicProgress } from '../../../../shared/progress';
import { routes } from '../app.routes';
import { Session } from '../session';
import { progressEntry } from './entry';

const counted = (name: string, answers: number, right = 0, seconds = 42): Counted => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name, answers, lately: answers < 10 ? null : { of: Math.min(answers, 20), right, seconds },
});
const topic = (one: Counted, change: Partial<TopicProgress> = {}): TopicProgress => ({ ...one, live: 50, missed: true, skills: [], ...change });
const full: Progress = {
  answers: 1412,
  next: 'word-analogy',
  subtests: [
    { id: 'verbal', name: 'Verbal Ability', topics: [topic(counted('Word meaning', 0), { missed: false }), topic(counted('Sentences', 3))] },
    {
      id: 'analytical', name: 'Analytical Ability',
      topics: [
        topic(counted('Word analogy', 60, 9), {
          skills: [counted('Cause', 0), counted('Degree', 9), counted('Worker', 10, 0, 1), counted('Tool', 12, 9), counted('Part', 20, 20), counted('Use', 21, 14)],
        }),
        topic(counted('Logic', 12, 9), { live: 0 }),
      ],
    },
  ],
};
const empty: Progress = {
  answers: 0, next: null,
  subtests: [{ id: 'verbal', name: 'Verbal Ability', topics: [topic(counted('Word meaning', 0), { missed: false, skills: [counted('Synonyms', 0)] })] }],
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
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding()), ...progressEntry] });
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
async function open(url = '/progress') {
  const harness = await RouterTestingHarness.create();
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  await harness.navigateByUrl(url);
  const all = (selector: string, root: Element = element) => [...root.querySelectorAll<HTMLElement>(selector)];
  const button = (name: string, root?: Element) => all('button', root).find((b) => text(b) === name)!;
  const topicOf = (name: string) => all('details').find((d) => text(d.querySelector('strong')) === name)!;
  const filled = () => all('button').filter((b) => !b.classList.contains('quiet')).map(text);
  return { element, all, button, topicOf, filled };
}
async function loaded() {
  const page = await open();
  await vi.waitFor(() => expect(page.element.querySelector('details')).not.toBeNull());
  return page;
}

test('each topic and skill says in words how the newest answers went, with the same in a bar from 10 answers on', async () => {
  const page = await loaded();
  expect(asked).toEqual(['/api/progress']);
  expect(page.all('h2').map(text)).toEqual(['A good next step', 'Verbal Ability', 'Analytical Ability']);
  const seen = (row: Element) => {
    const bar = row.querySelector('.bar');
    if (bar) expect(bar.getAttribute('aria-hidden')).toBe('true');
    return [text(row.firstElementChild), text(row.lastElementChild), bar && Math.round(parseFloat((bar.firstElementChild as HTMLElement).style.width))];
  };
  expect(page.all('summary > .counted').map(seen)).toEqual([
    ['Word meaning', 'No answers yet', null],
    ['Sentences', 'Not enough answers yet (3 of 10)', null],
    ['Word analogy', '9 of your last 20 right · usually 42 seconds', 45],
    ['Logic', '9 of 12 right · usually 42 seconds', 75],
  ]);
  expect(page.all('li', page.topicOf('Word analogy')).map(seen)).toEqual([
    ['Cause', 'No answers yet', null],
    ['Degree', 'Not enough answers yet (9 of 10)', null],
    ['Worker', '0 of 10 right · usually 1 second', 0],
    ['Tool', '9 of 12 right · usually 42 seconds', 75],
    ['Part', '20 of 20 right · usually 42 seconds', 100],
    ['Use', '14 of your last 20 right · usually 42 seconds', 70],
  ]);
  expect(text(page.element)).toContain('1,412 answers so far. These numbers show your practice here, not an exam score.');
  expect(page.element.textContent).not.toMatch(/%|weak|bad|slow/i);
  expect(page.element.querySelector('.problem, [role=alert]')).toBeNull();
  expect(page.all('details[open]')).toEqual([]);
});

test('the next step is the only filled button, and a double tap sends one practice of 10 questions and opens it', async () => {
  let answer!: (response: Response) => void;
  start = () => new Promise((resolve) => (answer = resolve));
  const page = await loaded();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  expect(text(page.element.querySelector('.next p'))).toBe('Word analogy: 9 of your last 20 right.');
  expect(page.filled()).toEqual(['Practise Word analogy']);
  const main = page.button('Practise Word analogy');
  main.click();
  main.click();
  await vi.waitFor(() => expect(sent).toEqual([{ id: expect.any(String), kind: 'practice', topic: 'word-analogy', count: 10 }]));
  answer(Response.json({}));
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/practice', sent[0]!.id]));
  expect(sent).toHaveLength(1);
});

test('without enough answers the next step is a mixed practice, and every topic can be opened', async () => {
  reply = () => Response.json(empty);
  const page = await loaded();
  expect(text(page.element.querySelector('.next p'))).toBe('After 10 answers in a topic, you see here how it goes.');
  expect(text(page.element)).not.toContain('so far');
  expect(page.filled()).toEqual(['Mixed practice']);
  expect(page.all('.bar')).toEqual([]);
  page.button('Mixed practice').click();
  await vi.waitFor(() => expect(sent).toEqual([{ id: expect.any(String), kind: 'practice', count: 10 }]));
});

test('a topic leads to its practice, its lessons and its mistakes, if there are any', async () => {
  const page = await loaded();
  const waysOut = (name: string) => page.all('a, button', page.topicOf(name)).map((e) => [text(e), e.getAttribute('href')]);
  expect(waysOut('Word meaning')).toEqual([
    ['Practise this topic', null],
    ['Lesson: Let the sentence prove it', '/lessons/sentence-proves'],
    ['Lesson: Test the word part', '/lessons/test-the-part'],
    ['Lesson: Praise, plain or insult?', '/lessons/praise-or-insult'],
  ]);
  expect(waysOut('Sentences')).toEqual([['Practise this topic', null], ['Your mistakes in this topic', '/mistakes?topic=sentences']]);
  expect(waysOut('Word analogy')).toEqual([
    ['Practise this topic', null],
    ['Lesson: Make the sentence exact', '/lessons/exact-sentence'],
    ['Lesson: Which way does it run?', '/lessons/which-way'],
    ['Your mistakes in this topic', '/mistakes?topic=word-analogy'],
  ]);
  expect(waysOut('Logic').map(([name]) => name)).toEqual([
    'Lesson: Draw it before you trust it', 'Lesson: Which way does “if” point?', 'Lesson: Start with the sure place', 'Your mistakes in this topic', // no live questions
  ]);
  page.button('Practise this topic', page.topicOf('Sentences')).click();
  await vi.waitFor(() => expect(sent).toMatchObject([{ kind: 'practice', topic: 'sentences', count: 10 }]));
});

test.each([
  ['Basic operations', 'Lesson: Same-size pieces first', '/lessons/same-size-pieces'],
  ['Word problems', 'Lesson: Percent of what is left', '/lessons/what-is-left'],
  ['Number sequence', 'Lesson: Look at the gaps', '/lessons/look-at-gaps'],
  ['Data interpretation', 'Lesson: Big jump or big percent?', '/lessons/jump-or-percent'],
  ['Sentence completion', 'Lesson: Find the link before the word', '/lessons/link-first'],
  ['Sentence structure', 'Lesson: Put it beside its word', '/lessons/beside-its-word'],
  ['Paragraph organization', 'Lesson: Who is “she”?', '/lessons/who-is-she'],
  ['Error recognition', 'Lesson: Find the real subject', '/lessons/real-subject'],
  ['Reading comprehension', 'Lesson: Point to the proof', '/lessons/point-to-proof'],
  ['Constitution', 'Lesson: What stops under martial law?', '/lessons/martial-law'],
  ['RA 6713', 'Lesson: A gift by any other name', '/lessons/gift-or-favor'],
  ['Human rights', 'Lesson: Every person, or only citizens?', '/lessons/every-person'],
  ['Environment', 'Lesson: What happens to it next?', '/lessons/what-next'],
])('the topic %s leads to its lesson', async (name, lesson, address) => {
  reply = () => Response.json({ ...empty, subtests: [{ ...empty.subtests[0]!, topics: [topic(counted(name, 0), { missed: false })] }] });
  const page = await loaded();
  expect(page.all('a', page.topicOf(name)).map((e) => [text(e), e.getAttribute('href')])).toEqual([[lesson, address]]);
});

test('the topic Assumptions leads to its three lessons', async () => {
  reply = () => Response.json({ ...empty, subtests: [{ ...empty.subtests[0]!, topics: [topic(counted('Assumptions', 0), { missed: false })] }] });
  const page = await loaded();
  expect(page.all('a', page.topicOf('Assumptions')).map((e) => [text(e), e.getAttribute('href')])).toEqual([
    ['Lesson: Must it be true?', '/lessons/must-be-true'],
    ['Lesson: Take it away and see', '/lessons/take-it-away'],
    ['Lesson: What else could explain it?', '/lessons/what-else'],
  ]);
});

test('a start that failed says so in the place of the hint, with the code last, and tries again with the same id', async () => {
  start = refused;
  const page = await loaded();
  const topic = page.topicOf('Sentences');
  const room = topic.querySelector<HTMLElement>('app-practise-topic > .room')!;
  expect(text(room)).toBe('Up to 10 questions, more of them from what you find hard.');
  const tap = () => page.button('Practise this topic', topic).click();
  tap();
  await vi.waitFor(() => expect(text(room.querySelector('[role=alert]'))).toContain('Something went wrong'));
  // It has the room of this very text. The number of letters doesn't tell how many lines a text needs.
  expect([...room.querySelectorAll<HTMLElement>('[data-longest]')].map((e) => e.dataset['longest'])).toContain(text(room));
  expect(text(page.element.querySelector('main')!.lastElementChild)).toBe('If it keeps happening, send this code: r-1');
  expect(page.all('[role=alert]')).toHaveLength(1);
  tap();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1]).toEqual(sent[0]);
});

test('before the reply there is only the way back, and after a failure "Try again" loads the numbers', async () => {
  reply = refused;
  vi.useFakeTimers();
  const page = await open();
  const controls = () => page.all('main :is(a, button, summary)').map(text);
  expect(text(page.element.querySelector('[role=status]'))).toBe('Getting things ready…');
  expect(controls()).toEqual(['Back to Today']);
  expect(document.activeElement).toBe(page.element.querySelector('h1'));
  await vi.advanceTimersByTimeAsync(1100);
  expect(page.element.querySelector('[role=alert]')).not.toBeNull();
  expect(controls()).toEqual(['Back to Today', 'Try again']);
  expect(text(page.element)).not.toMatch(/answers|right/);
  reply = () => Response.json(full);
  page.button('Try again').click();
  expect(document.activeElement).toBe(page.element.querySelector('h1'));
  await vi.advanceTimersByTimeAsync(100);
  expect(page.element.querySelector('[role=alert]')).toBeNull();
  expect(page.all('details')).toHaveLength(4);
});

test('Today has a tile for it, which asks for nothing', async () => {
  await TestBed.inject(Session).load();
  const page = await open('/');
  expect(text(page.element.querySelector('a.tile[href="/progress"]'))).toBe('Progress');
  expect(asked).toEqual([]);
});
