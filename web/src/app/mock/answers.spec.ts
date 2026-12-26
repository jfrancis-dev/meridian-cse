// The answers of a mock that has ended: the list, its groups, and one question at a time.
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { MockAnswers } from '../../../../shared/mock';
import { routes } from '../app.routes';

type Kind = 'right' | 'wrong' | 'blank';
/** The right option is always 4. */
const answersOf = (...kinds: Kind[]): MockAnswers => ({
  questions: kinds.map((_, i) => ({
    id: `q-${i + 1}`, version: 1, topic: 'logic', skill: 'x', stem: `Stem ${i + 1}`, stimulus: null,
    options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
  })),
  solved: Object.fromEntries(kinds.map((kind, i) => [`q-${i + 1}`, {
    number: i + 1, correct: kind === 'right', chosen: kind === 'right' ? 4 : kind === 'wrong' ? 1 : null, answer: 4,
    rationales: { 1: 'Why not 1', 2: 'Why not 2', 3: 'Why not 3', 4: 'Why 4' }, solution: 'The solution', trap: null, source: null,
  }])),
});
let reply: () => Response;
let asked: string[];

beforeEach(() => {
  asked = [];
  reply = () => Response.json(answersOf('right', 'wrong', 'blank', 'wrong', 'right', 'wrong'));
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    asked.push(url);
    if (url === '/api/mocks/m-1/answers') return reply();
    return Response.json({ error: 'invalid', requestId: 'r-1' }, { status: 400 }); // never tried again, which could reach the next test file
  });
});
afterEach(() => vi.unstubAllGlobals());

const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
async function open(query = '', wanted = 'Your answers') {
  const harness = await RouterTestingHarness.create(`/mock/m-1/answers${query}`);
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const all = (selector: string) => [...element.querySelectorAll<HTMLElement>(selector)];
  const heading = () => text(element.querySelector('h1'));
  const nameOf = (e: Element) => e.getAttribute('aria-label') ?? text(e);
  await vi.waitFor(() => expect(heading()).toBe(wanted));
  await harness.fixture.whenStable();
  return {
    element, all, heading,
    tap: async (name: string) => {
      all('button').find((b) => nameOf(b) === name)!.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      await harness.fixture.whenStable();
    },
    names: (selector: string) => all(selector).map(nameOf),
    pressed: () => all('.groups [aria-pressed=true]').map(text),
    has: (part: string) => text(element)!.includes(part),
    focused: () => document.activeElement === element.querySelector('h1'),
  };
}

test('it opens with the misses, by the numbers of the exam, with a sign and words', async () => {
  const page = await open();
  expect(page.focused()).toBe(true);
  expect(page.names('.groups button')).toEqual(['Misses 3', 'Blank 1', 'All 6']);
  expect(page.pressed()).toEqual(['Misses 3']);
  expect(page.names('ol button')).toEqual(['Question 2, wrong', 'Question 4, wrong', 'Question 6, wrong']);
  expect(page.all('a').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Back to your result', '/mock/m-1']]);
  await page.tap('All 6');
  expect(page.pressed()).toEqual(['All 6']);
  expect(page.all('ol button').map(text)).toEqual(['1✓', '2✗', '3–', '4✗', '5✓', '6✗']);
  expect(page.names('ol button')[2]).toBe('Question 3, blank');
  expect(page.element.querySelector('app-question')).toBeNull();
  expect(asked).toEqual(['/api/mocks/m-1/answers']);
});

test('a question keeps its number of the exam when one before it was withdrawn later', async () => {
  const { questions, solved } = answersOf('right', 'wrong', 'blank', 'wrong');
  reply = () => Response.json({ questions: questions.filter((_, i) => i !== 1), solved });
  const page = await open('?show=all');
  expect(page.names('ol button')).toEqual(['Question 1, right', 'Question 3, blank', 'Question 4, wrong']);
  await page.tap('Question 4, wrong');
  expect(page.heading()).toBe('Question 4');
  expect(page.has('3 of 3 questions')).toBe(true);
});

test('the steps stay inside the group, and only one question is ever drawn', async () => {
  const page = await open();
  const state = () => {
    expect(page.all('app-question')).toHaveLength(1);
    return [page.heading(), text(page.element.querySelector('.top p')), page.has(`Stem ${page.heading()!.split(' ')[1]}`), page.focused()];
  };
  await page.tap('Question 4, wrong');
  expect(state()).toEqual(['Question 4', '2 of 3 misses', true, true]);
  expect(TestBed.inject(Router).url).toBe('/mock/m-1/answers?show=misses&q=q-4');
  const next = page.all('.steps button')[1]!;
  await page.tap('Next');
  expect(state()).toEqual(['Question 6', '3 of 3 misses', true, true]);
  expect(page.names('.steps button')).toEqual(['Previous', 'Back to the list']);
  expect(page.all('.steps button')[1]).not.toBe(next); // another element, for quick taps
  await page.tap('Previous');
  await page.tap('Previous');
  expect(state()).toEqual(['Question 2', '1 of 3 misses', true, true]);
  expect(page.all('.steps button')[0]!.getAttribute('aria-disabled')).toBe('true');
  await page.tap('Previous');
  expect(page.heading()).toBe('Question 2');
  await page.tap('All answers');
  expect([page.heading(), page.pressed(), page.focused()]).toEqual(['Your answers', ['Misses 3'], true]);
  expect(asked).toHaveLength(1);
});

test('a refresh returns to the same group and question', async () => {
  const page = await open('?show=all&q=q-5', 'Question 5');
  expect(page.has('5 of 6 questions')).toBe(true);
  await page.tap('Next');
  await page.tap('Back to the list');
  expect([page.heading(), page.pressed()]).toEqual(['Your answers', ['All 6']]);
});

test('a miss shows both options, why, and the way to its card', async () => {
  const page = await open('?show=misses&q=q-2', 'Question 2');
  expect(page.all('.verdict').map(text)).toEqual(['✗ Your answer', '✓ Correct answer']);
  expect(page.names('h2')).toEqual(['Why your answer is wrong', 'Why the correct answer is right']);
  expect(page.all('.halves a').map((a) => a.getAttribute('href'))).toEqual(['/mistakes/q-2']);
  expect(page.has('You left this blank')).toBe(false);
});

test('a blank one says so, has the right option marked, and no word about a wrong answer', async () => {
  const page = await open('?show=blank&q=q-3', 'Question 3');
  expect(page.has('1 of 1 blank question')).toBe(true);
  expect(page.has('You left this blank.')).toBe(true);
  expect(page.all('.verdict').map(text)).toEqual(['✓ Correct answer']);
  expect(page.names('h2')).toEqual(['Why the correct answer is right']);
  expect(page.all('app-explanation li')).toHaveLength(3);
  expect(page.all('.halves a')).toEqual([]);
  expect(page.names('.steps button')).toEqual(['Previous', 'Back to the list']);
});

test.each([
  [['right', 'blank'], 'Blank 1'], [['right', 'right'], 'All 2'], [['blank', 'blank'], 'Blank 2'],
] as [Kind[], string][])('without a miss (%j) it opens with "%s", and an empty group does nothing', async (kinds, first) => {
  reply = () => Response.json(answersOf(...kinds));
  // Also if the address asks for the empty one, or for a question that isn't in the group.
  const page = await open('?show=misses&q=q-9');
  expect(page.pressed()).toEqual([first]);
  await page.tap('Misses 0');
  expect(page.pressed()).toEqual([first]);
});

test('a failure can be tried again, and a mock that has not ended leads to its own screen', async () => {
  const good = reply;
  reply = () => Response.json({ error: 'invalid', requestId: 'r-7' }, { status: 400 });
  const page = await open('', 'Your answers could not load');
  expect(text(page.element.querySelector('app-problem'))).toContain('r-7');
  reply = good;
  await page.tap('Try again');
  await vi.waitFor(() => expect(page.heading()).toBe('Your answers'));
  expect(page.focused()).toBe(true);

  reply = () => Response.json({ error: 'not_found', requestId: 'r-8' }, { status: 404 });
  await TestBed.inject(Router).navigateByUrl('/mock');
  await TestBed.inject(Router).navigateByUrl('/mock/m-1/answers');
  await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/mock/m-1'));
});
