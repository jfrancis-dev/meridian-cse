import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PublicQuestion } from '../../../shared/question';
import type { Feedback, QuizSession } from '../../../shared/quiz';
import { routes } from './app.routes';
import { Moments, type Moment } from './moments';

const question = (n: number): PublicQuestion => ({
  id: `q-${n}`, version: 1, topic: 'logic', skill: 'logic-x', stem: `Stem ${n}`, stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const right: Feedback = {
  correct: true, chosen: 3, answer: 3, solution: 'Solution', trap: null, source: null, xp: 0, card: null, review: null, reason: null,
  rationales: { 1: 'Reason 1', 2: 'Reason 2', 3: 'Reason 3', 4: 'Reason 4' },
};
const wrong: Feedback = { ...right, correct: false, chosen: 1 };

let feedback: QuizSession['feedback'];
let answer: () => Response | Promise<Response>;
let heard: Moment[];
const handleError = vi.fn<(error: unknown) => void>();

beforeEach(() => {
  TestBed.configureTestingModule({
    providers: [provideRouter(routes, withComponentInputBinding()), { provide: ErrorHandler, useValue: { handleError } }],
  });
  localStorage.clear();
  handleError.mockClear();
  feedback = {};
  heard = [];
  vi.stubGlobal('fetch', async (url: string) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/topics') return Response.json({ topics: [] });
    if (url.endsWith('/answers')) return answer();
    const quiz: QuizSession = { id: 's-1', kind: 'practice', finishedAt: null, questions: [1, 2].map(question), feedback };
    return Response.json(quiz);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** Hears all but the taps, because most tests here are about the reply. */
const listen = () => TestBed.inject(Moments).listen((moment) => moment.kind !== 'picked' && heard.push(moment));

async function open(url = '/practice/s-1') {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  const status = () => element.querySelector('app-result-panel .status')?.textContent?.trim();
  await vi.waitFor(() => expect(button('Option 3')).toBeDefined());
  return { element, button, status };
}

test('a right and a wrong answer are each reported once, with the feedback', async () => {
  listen();
  answer = () => Response.json(right);
  const page = await open();
  expect(heard).toEqual([]);
  page.button('Option 3')!.click();
  await vi.waitFor(() => expect(page.button('Next question')).toBeDefined());
  expect(heard).toEqual([{ kind: 'correct', feedback: right }]);

  answer = () => Response.json(wrong);
  page.button('Next question')!.click();
  await vi.waitFor(() => expect(page.element.querySelector('.stem')!.textContent).toBe('Stem 2'));
  page.button('Option 1')!.click();
  await vi.waitFor(() => expect(page.button('See results')).toBeDefined());
  expect(heard.slice(1)).toEqual([{ kind: 'missed', feedback: wrong }]);
});

test('an answer that is saved only by "Try again" is reported once, then', async () => {
  listen();
  answer = () => {
    throw new TypeError('offline');
  };
  const page = await open();
  vi.useFakeTimers();
  page.button('Option 3')!.click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(page.button('Try again')).toBeDefined();
  expect(heard).toEqual([]);
  answer = () => Response.json(right);
  page.button('Try again')!.click();
  await vi.advanceTimersByTimeAsync(100);
  expect(page.status()).toBe('Correct');
  expect(heard).toEqual([{ kind: 'correct', feedback: right }]);
});

test('a tap reports "picked" once, inside the tap, and "Try again" and a refresh do not', async () => {
  const kinds: string[] = [];
  const hearAll = () => TestBed.inject(Moments).listen((moment) => kinds.push(moment.kind));
  hearAll();
  answer = () => {
    throw new TypeError('offline');
  };
  const page = await open();
  vi.useFakeTimers();
  page.button('Option 3')!.click();
  expect(kinds).toEqual(['picked']);
  page.button('Option 3')!.click();
  page.button('Option 1')!.click();
  await vi.advanceTimersByTimeAsync(10_000);
  page.button('Try again')!.click();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(page.button('Try again')).toBeDefined();
  expect(kinds).toEqual(['picked']);
  vi.useRealTimers();

  // The answer is still kept in the browser, so opening the practice again sends it.
  expect(localStorage).toHaveLength(1);
  answer = () => Response.json(right);
  await TestBed.inject(Router).navigateByUrl('/practice');
  await TestBed.inject(Router).navigateByUrl('/practice/s-1?q=q-1');
  await vi.waitFor(() => expect(kinds).toEqual(['picked', 'left', 'correct']));
});

test.each(['cracked', 'mastered'] as const)('a "%s" card is reported once, after the answer, and the XP shows', async (card) => {
  listen();
  const paid: Feedback = { ...right, xp: 30, card };
  answer = () => Response.json(paid);
  const page = await open();
  page.button('Option 3')!.click();
  await vi.waitFor(() => expect(page.button('Next question')).toBeDefined());
  expect(heard).toEqual([{ kind: 'correct', feedback: paid }, { kind: card }]);
  expect(page.status()).toBe('Correct');
  expect(page.element.querySelector('app-result-panel .status + p')!.textContent).toBe('+30 XP');
});

test('an answer that earns nothing shows no XP', async () => {
  answer = () => Response.json(wrong);
  const page = await open();
  page.button('Option 1')!.click();
  await vi.waitFor(() => expect(page.button('Next question')).toBeDefined());
  expect(page.element.textContent).not.toContain('XP');
});

test('a refresh reports nothing', async () => {
  listen();
  feedback = { 'q-1': { ...right, xp: 10, card: 'cracked' } };
  const page = await open('/practice/s-1?q=q-1');
  await vi.waitFor(() => expect(page.status()).toBe('Correct'));
  expect(page.element.textContent).toContain('+10 XP');
  expect(heard).toEqual([]);
});

test('an answer that is saved after she left is not reported', async () => {
  listen();
  let reply: ((response: Response) => void) | undefined;
  answer = () => new Promise((resolve) => (reply = resolve));
  const page = await open();
  page.button('Option 3')!.click();
  await vi.waitFor(() => expect(reply).toBeDefined());
  await TestBed.inject(Router).navigateByUrl('/practice');
  reply!(Response.json(right));
  await vi.waitFor(() => expect(localStorage).toHaveLength(0)); // the reply has arrived
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(heard).toEqual([{ kind: 'left' }]);
});

test('a listener that throws disturbs neither the player nor the next listener', async () => {
  const broken = new Error('no sound');
  TestBed.inject(Moments).listen(() => {
    throw broken;
  });
  listen();
  answer = () => Response.json(right);
  const page = await open();
  page.button('Option 3')!.click();
  await vi.waitFor(() => expect(page.status()).toBe('Correct'));
  expect(page.element.textContent).toContain('Reason 3');
  expect(page.button('Try again')).toBeUndefined();
  expect(page.element.querySelector('[role=alert]')).toBeNull();
  expect(heard).toEqual([{ kind: 'correct', feedback: right }]);
  expect(handleError.mock.calls).toEqual([[broken], [broken]]); // the tap and the reply
});

test('a listener can stop, and one that starts late hears nothing old', () => {
  const moments = TestBed.inject(Moments);
  moments.report({ kind: 'levelUp' });
  const stop = listen();
  moments.report({ kind: 'mockDone' });
  stop();
  moments.report({ kind: 'planDone' });
  expect(heard).toEqual([{ kind: 'mockDone' }]);
});
