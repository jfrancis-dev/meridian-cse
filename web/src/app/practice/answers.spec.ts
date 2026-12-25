// What the player does when an answer cannot be saved, and the report form.
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PublicQuestion } from '../../../../shared/question';
import type { Feedback, NewAnswer, NewReport, QuizSession } from '../../../../shared/quiz';
import { routes } from '../app.routes';
import { Moments, type Moment } from '../moments';
import { Session } from '../session';

const question = (n: number): PublicQuestion => ({
  id: `q-${n}`, version: n, topic: 'logic', skill: 'logic-x', stem: `Stem ${n}`, stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const right: Feedback = {
  correct: true, chosen: 3, answer: 3, solution: 'Solution', trap: null, source: null, xp: 0, card: null, review: null, reason: null,
  rationales: { 1: 'Reason 1', 2: 'Reason 2', 3: 'Reason 3', 4: 'Reason 4' },
};
const quizWith = (count: number, change: Partial<QuizSession> = {}): QuizSession => ({
  id: 's-1', kind: 'practice', finishedAt: null, questions: [1, 2, 3].slice(0, count).map(question), feedback: {}, ...change,
});
const refused = (error: string, status: number) => () => Response.json({ error, requestId: 'r-1' }, { status });
const offline = () => {
  throw new TypeError('offline');
};
/** Nothing done today, and no lesson. */
const plan = { size: 20, left: 20, lessonDone: true };
const kept: NewAnswer = { id: 'kept-id', questionId: 'q-2', chosen: 3, ms: 1234 };
const key = 'unsent:s-1';

type Reply = () => Response | Promise<Response>;
let replies: { session: Reply; answer: Reply; finish: Reply; report: Reply; change: Reply; mistake: Reply };
let sent: { url: string; body: unknown }[];

beforeEach(() => {
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
  localStorage.clear();
  sent = [];
  replies = {
    session: () => Response.json(quizWith(3)),
    answer: () => Response.json(right),
    finish: () => Response.json({ answered: 2, correct: 1 }),
    report: () => new Response(null, { status: 204 }),
    change: () => Response.json({}), // the player does not read it
    mistake: () => Response.json({ reason: null }), // only the part that it reads
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan });
    if (url === '/api/topics') return Response.json({ topics: [] });
    sent.push({ url, body: init?.body ? JSON.parse(init.body as string) : null });
    if (url.endsWith('/answers')) return replies.answer();
    if (url.endsWith('/finish')) return replies.finish();
    if (url.startsWith('/api/mistakes/')) return init?.method === 'PATCH' ? replies.change() : replies.mistake();
    return url === '/api/reports' ? replies.report() : replies.session();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const answersSent = () => sent.filter((s) => s.url === '/api/sessions/s-1/answers').map((s) => s.body as NewAnswer);
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(url = '/practice/s-1') {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  const heading = () => element.querySelector('h1')?.textContent;
  const status = () => element.querySelector('app-result-panel .status')?.textContent?.trim();
  const pressed = () => element.querySelector('[aria-pressed=true]')?.textContent?.trim();
  return { element, button, heading, status, pressed, router: TestBed.inject(Router) };
}
/** Opens the practice and chooses the right option of the question on the screen. */
async function answered(url?: string) {
  const page = await open(url);
  await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
  page.button('Option 3')!.click();
  return page;
}

describe('without a connection', () => {
  test('the option stays pressed, 4 requests go out with one id, and "Try again" then works', async () => {
    replies.answer = offline;
    const page = await open();
    await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
    vi.useFakeTimers();
    page.button('Option 3')!.click();
    const [, stored] = [await vi.advanceTimersByTimeAsync(100), JSON.parse(localStorage.getItem(key)!) as NewAnswer];
    expect(stored).toEqual(answersSent()[0]);
    for (const [wait, count] of [[800, 1], [200, 2], [1800, 2], [200, 3], [3800, 3]] as const) {
      await vi.advanceTimersByTimeAsync(wait);
      expect(answersSent()).toHaveLength(count);
      expect(page.status()).toBe('Checking your answer…');
      expect(page.pressed()).toBe('Option 3');
      expect(page.button('Try again')).toBeUndefined();
    }
    await vi.advanceTimersByTimeAsync(300);
    expect(answersSent()).toEqual(Array(4).fill(stored));
    expect(page.status()).toBe('');
    expect(page.element.querySelector('[role=alert]')!.textContent).toContain('Check your connection');
    expect(page.element.textContent).not.toMatch(/Correct|Solution|Next question/);

    let answer!: (response: Response) => void;
    replies.answer = () => new Promise((resolve) => (answer = resolve));
    const again = page.button('Try again')!;
    again.click();
    again.click();
    await vi.advanceTimersByTimeAsync(100);
    expect(again.getAttribute('aria-disabled')).toBe('true');
    expect(page.status()).toBe('Checking your answer…');
    answer(Response.json(right));
    await vi.advanceTimersByTimeAsync(100);
    expect(answersSent()).toEqual(Array(5).fill(stored));
    expect(page.status()).toBe('Correct');
    expect(page.button('Try again')).toBeUndefined();
    expect(document.activeElement).toBe(page.element.querySelector('[role=status]'));
    expect(localStorage).toHaveLength(0);
  });

  test('an answer from before is sent again with the same id, before the place in the address', async () => {
    localStorage.setItem(key, JSON.stringify(kept));
    let answer!: (response: Response) => void;
    replies.answer = () => new Promise((resolve) => (answer = resolve));
    const page = await open('/practice/s-1?q=q-3');
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    await vi.waitFor(() => expect(answersSent()).toEqual([kept]));
    expect(page.pressed()).toBe('Option 3');
    expect(page.status()).toBe('Checking your answer…');
    await vi.waitFor(() => expect(page.router.url).toBe('/practice/s-1?q=q-2'));
    answer(Response.json(right));
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(localStorage).toHaveLength(0);
  });

  test.each([
    ['its question has feedback', () => quizWith(3, { feedback: { 'q-2': right } }), 'Question 1 of 3'],
    ['its question is gone', () => quizWith(1), 'Question 1 of 1'],
    ['the practice is finished', () => quizWith(3, { finishedAt: '2027-01-05T00:00:00.000Z' }), 'You got 1 of 2'],
  ])('an answer from before is dropped if %s', async (_name, session, title) => {
    localStorage.setItem(key, JSON.stringify(kept));
    replies.session = () => Response.json(session());
    const { heading } = await open();
    await vi.waitFor(() => expect(heading()).toBe(title));
    expect(answersSent()).toEqual([]);
    expect(localStorage).toHaveLength(0);
  });

  test.each(['refuses', 'has something else in'])('it works when the browser %s its storage', async (how) => {
    if (how === 'refuses')
      for (const method of ['getItem', 'setItem', 'removeItem'] as const)
        vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new DOMException('refused', 'SecurityError');
        });
    else localStorage.setItem(key, '{"id":');
    const page = await answered();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
  });
});

describe('the panel while an answer is on its way', () => {
  test('it stays out of sight for 400 ms, by a timer, because reduced motion ends every animation', async () => {
    replies.answer = () => new Promise(() => {});
    const page = await open();
    await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
    vi.useFakeTimers();
    page.button('Option 3')!.click();
    await vi.advanceTimersByTimeAsync(350);
    const visibility = () => getComputedStyle(page.element.querySelector('app-result-panel')!).visibility;
    expect(page.status()).toBe('Checking your answer…');
    expect(visibility()).toBe('hidden');
    await vi.advanceTimersByTimeAsync(150);
    expect(visibility()).toBe('visible');
  });

  test('after a failed save it does not cover the option that has the keyboard focus', async () => {
    replies.answer = refused('invalid', 400);
    const page = await open();
    await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
    const scrollBy = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    const intoView = vi.fn(); // jsdom has none
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: intoView, configurable: true });
    // The panel takes the last 300 px of the window, and the option ends 100 px below its edge.
    vi.spyOn(page.element.querySelector<HTMLElement>('app-result-panel')!, 'offsetHeight', 'get').mockReturnValue(300);
    const option = page.button('Option 3')!;
    const bottom = window.innerHeight - 200;
    vi.spyOn(option, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, bottom - 48, 300, 48));
    option.focus();
    vi.spyOn(option, 'matches').mockReturnValue(true); // :focus-visible
    option.click();
    await vi.waitFor(() => expect(page.element.querySelector('[role=alert]')).not.toBeNull());
    await vi.waitFor(() => expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 108 })));
    // Any later scroll would cut off this smooth one.
    expect(intoView.mock.invocationCallOrder.at(-1)).toBeLessThan(scrollBy.mock.invocationCallOrder[0]!);
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView;
  });
});

describe('a refused answer', () => {
  test('withdrawn: the question is skipped with a note, and the rest goes on', async () => {
    replies.answer = refused('question_withdrawn', 409);
    const page = await answered();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 1 of 2'));
    expect(page.element.querySelector('.stem')!.textContent).toBe('Stem 2');
    const note = page.element.querySelector('#skipped')!;
    expect(note.textContent).toBe('That question was withdrawn, so it was skipped.');
    expect(page.element.querySelector('h1')!.getAttribute('aria-describedby')).toBe('skipped');
    expect(page.pressed()).toBeUndefined();
    expect(localStorage).toHaveLength(0);

    replies.answer = () => Response.json(right);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.button('Next question')).toBeDefined());
    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 2'));
    expect(page.element.querySelector('#skipped')).toBeNull();
  });

  test('withdrawn, then the last one is answered: the results do not say that it was skipped', async () => {
    replies.session = () => Response.json(quizWith(2));
    replies.answer = refused('question_withdrawn', 409);
    const page = await answered();
    await vi.waitFor(() => expect(page.element.querySelector('#skipped')).not.toBeNull());
    replies.answer = () => Response.json(right);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.button('See results')).toBeDefined());
    page.button('See results')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 2'));
    expect(page.element.querySelector('#skipped')).toBeNull();
  });

  test('withdrawn, and it was the last one: the results, with the same note', async () => {
    replies.session = () => Response.json(quizWith(1));
    replies.answer = refused('question_withdrawn', 409);
    replies.finish = () => Response.json({ answered: 0, correct: 0 });
    const page = await answered();
    await vi.waitFor(() => expect(page.heading()).toBe('Nothing left to practise here'));
    expect(page.element.textContent).toContain('That question was withdrawn');
  });

  test('invalid: the problem shows, she can choose again, and it does not come back', async () => {
    replies.answer = () => pause().then(refused('invalid', 400)); // the press shows first, as with a real server
    const page = await answered();
    await vi.waitFor(() => expect(page.element.querySelector('[role=alert]')).not.toBeNull());
    expect(page.element.textContent).toContain('r-1');
    expect(page.pressed()).toBeUndefined();
    expect(page.button('Try again')).toBeUndefined();
    expect(localStorage).toHaveLength(0);
    replies.answer = () => Response.json(right);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(page.element.querySelector('[role=alert]')).toBeNull();
    const [first, second] = answersSent();
    expect(second!.id).not.toBe(first!.id);
  });

  test('withdrawn, then the practice turns out to be finished: the results do not say that one was skipped', async () => {
    replies.answer = refused('question_withdrawn', 409);
    const page = await answered();
    await vi.waitFor(() => expect(page.element.querySelector('#skipped')).not.toBeNull());
    replies.answer = refused('session_finished', 409);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 2'));
    expect(page.element.querySelector('#skipped')).toBeNull();
  });

  test('the practice is finished: the results show', async () => {
    replies.answer = refused('session_finished', 409);
    const page = await answered();
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 2'));
    expect(localStorage).toHaveLength(0);
  });

  test('not found: back to Today', async () => {
    replies.answer = refused('not_found', 404);
    const page = await answered();
    await vi.waitFor(() => expect(page.router.url).toBe('/'));
    expect(localStorage).toHaveLength(0);
  });

  test('signed out: sign-in shows, and the answer is kept with its place', async () => {
    replies.answer = refused('signed_out', 401);
    const page = await answered('/practice/s-1?q=q-2');
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(answersSent()[0]);
    expect(page.router.url).toBe('/practice/s-1?q=q-2');
  });

  test.each([
    ['saved', () => Response.json(right), 0], ['not_found', refused('not_found', 404), 0],
    ['session_finished', refused('session_finished', 409), 0], ['signed_out', refused('signed_out', 401), 1],
  ] as const)('after she left, a late "%s" changes nothing on the screen', async (_name, reply, left) => {
    const answers: ((response: Response) => void)[] = [];
    replies.answer = () => new Promise((resolve) => answers.push(resolve));
    const page = await answered();
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    await page.router.navigateByUrl('/practice');
    answers[0]!(reply());
    if (left) {
      await vi.waitFor(() => expect(answers).toHaveLength(2)); // once more, with a new token
      answers[1]!(reply());
    }
    await pause();
    expect(page.router.url).toBe('/practice');
    expect(page.heading()).toBe('Choose a topic');
    expect(TestBed.inject(Session).state().status).not.toBe('signed-out');
    expect(localStorage).toHaveLength(left);
    expect(sent.some((s) => s.url.endsWith('/finish'))).toBe(false);
  });
});

describe('the link "Today"', () => {
  const link = (element: HTMLElement) => element.querySelector<HTMLAnchorElement>('.top a')!;
  /** Follows it, to a Today that offers this practice. */
  async function leave(page: Awaited<ReturnType<typeof open>>, answered = 0) {
    const reply = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      url === '/api/today' ? Response.json({ open: { id: 's-1', answered, total: 3 }, due: 7, plan }) : reply(url, init));
    await TestBed.inject(Session).load();
    link(page.element).click();
    await vi.waitFor(() => expect(page.heading()).toBe('Today'));
    await vi.waitFor(() => expect(offer(page.element)).toBeDefined());
  }
  const offer = (element: HTMLElement) =>
    [...element.querySelectorAll<HTMLAnchorElement>('a')].find((a) => a.textContent!.includes('Continue your practice'));

  test.each(['practice', 'review'] as const)('is in the first row of a %s before and after an answer, and not in the score', async (kind) => {
    replies.session = () => Response.json(quizWith(1, { kind }));
    const page = await open();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 1 of 1'));
    const first = link(page.element);
    expect(first.getAttribute('href')).toBe('/');
    expect(first.querySelector('[aria-hidden=true]')!.textContent).toBe('← ');
    expect(first.textContent).toBe('← Today');
    // The focus is on the heading, and the link comes before it, so Tab still goes to the question.
    await vi.waitFor(() => expect(document.activeElement).toBe(page.element.querySelector('h1')));
    expect(first.compareDocumentPosition(document.activeElement!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(link(page.element)).toBe(first);
    page.button('See results')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 2'));
    expect(link(page.element)).toBeNull();
  });

  test('is there too when the practice cannot load', async () => {
    replies.session = refused('invalid', 400);
    const page = await open();
    await vi.waitFor(() => expect(page.heading()).toBe('The practice could not load'));
    await leave(page);
  });

  test('before any answer: Today offers the practice, and it opens again', async () => {
    const page = await open();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 1 of 3'));
    await leave(page);
    expect(offer(page.element)!.textContent!.trim()).toBe('Continue your practice (0 of 3 answered)');
    offer(page.element)!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 1 of 3'));
    expect(sent.filter((s) => s.url.endsWith('/finish'))).toEqual([]);
  });

  test.each([
    ['saved', () => Response.json(right)], ['question_withdrawn', refused('question_withdrawn', 409)],
    ['session_finished', refused('session_finished', 409)], ['invalid', refused('invalid', 400)],
  ] as const)('while an answer is on its way: its late reply (%s) changes nothing on Today', async (_name, reply) => {
    const answers: ((response: Response) => void)[] = [];
    replies.answer = () => new Promise((resolve) => answers.push(resolve));
    const page = await answered();
    await vi.waitFor(() => expect(answersSent()).toHaveLength(1));
    await leave(page);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(answersSent()[0]);
    await vi.waitFor(() => expect(answers).toHaveLength(2)); // Today sends it too, with the same id
    expect(answersSent()[1]).toEqual(answersSent()[0]);
    const heard: Moment[] = [];
    TestBed.inject(Moments).listen((moment) => heard.push(moment));
    const before = page.element.textContent;
    for (const answer of answers) answer(reply());
    await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    await pause();
    expect(page.element.textContent).toBe(before);
    expect(page.router.url).toBe('/');
    expect(heard).toEqual([]);
  });

  test('after a failed save: the answer waits, and "Continue your practice" sends it again', async () => {
    replies.answer = offline;
    const page = await open();
    await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
    vi.useFakeTimers();
    page.button('Option 3')!.click();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(page.button('Try again')).toBeDefined();
    vi.useRealTimers();
    await leave(page);
    replies.answer = () => Response.json(right);
    offer(page.element)!.click();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(page.heading()).toBe('Question 1 of 3');
    expect(new Set(answersSent().map((a) => a.id)).size).toBe(1);
    expect(localStorage).toHaveLength(0);
  });

  test('after a failed save in a review, which Today does not offer: Today sends the answer itself', async () => {
    replies.session = () => Response.json(quizWith(3, { kind: 'review' }));
    replies.answer = offline;
    const page = await open();
    await vi.waitFor(() => expect(page.button('Option 3')).toBeDefined());
    vi.useFakeTimers();
    page.button('Option 3')!.click();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(page.button('Try again')).toBeDefined();
    vi.useRealTimers();
    const [first] = answersSent();
    const before = answersSent().length;
    replies.answer = () => Response.json(right);
    await leave(page);
    await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    expect(answersSent().slice(before)).toEqual([first]);
    expect(page.heading()).toBe('Today');
  });
});

test('if the results do not load, the explanation stays and the button works again', async () => {
  replies.session = () => Response.json(quizWith(1, { feedback: { 'q-1': right } }));
  replies.finish = refused('invalid', 400);
  const page = await open('/practice/s-1?q=q-1');
  await vi.waitFor(() => expect(page.button('See results')).toBeDefined());
  page.button('See results')!.click();
  await vi.waitFor(() => expect(page.element.textContent).toContain('r-1'));
  expect(page.status()).toBe('Correct');
  replies.finish = () => Response.json({ answered: 1, correct: 1 });
  page.button('See results')!.click();
  await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 1'));
});

describe('after a miss', () => {
  const wrong: Feedback = { ...right, correct: false, chosen: 1 };
  const chosen = (element: HTMLElement) =>
    element.querySelector('app-miss-reason [aria-pressed=true]')?.textContent?.replace(/\s+/g, ' ').trim();

  test('one tap saves why, a failure does not stop her, and the next question starts without it', async () => {
    replies.answer = () => Response.json(wrong);
    replies.change = refused('invalid', 400);
    const page = await answered();
    await vi.waitFor(() => expect(page.button('Misread it')).toBeDefined());
    expect(chosen(page.element)).toBeUndefined();
    page.button('Misread it')!.click();
    await vi.waitFor(() => expect(page.element.querySelector('[role=alert]')).not.toBeNull());
    expect(chosen(page.element)).toBeUndefined();
    expect(page.button('Next question')!.getAttribute('aria-disabled')).toBeNull();
    replies.change = () => Response.json({});
    page.button('Misread it')!.click();
    await vi.waitFor(() => expect(page.element.querySelector('[role=alert]')).toBeNull());
    expect(chosen(page.element)).toBe('✓ Misread it');
    expect(sent.filter((s) => s.url.startsWith('/api/mistakes'))).toEqual(
      Array(2).fill({ url: '/api/mistakes/q-1', body: { reason: 'careless' } }),
    );

    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    expect(page.element.querySelector('app-miss-reason')).toBeNull();
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.button('Misread it')).toBeDefined());
    expect(chosen(page.element)).toBeUndefined();
  });

  test('after a lost reply it shows the reason that the server has, or none if it cannot ask', async () => {
    replies.answer = () => Response.json(wrong);
    replies.change = offline;
    replies.mistake = () => Response.json({ reason: 'careless' }); // it was saved
    const page = await answered();
    await vi.waitFor(() => expect(page.button('Misread it')).toBeDefined());
    const alert = () => page.element.querySelector('app-miss-reason [role=alert]');
    page.button('Misread it')!.click();
    await vi.waitFor(() => expect(page.button('Misread it')!.getAttribute('aria-disabled')).toBe('true'));
    expect(page.button('Next question')!.getAttribute('aria-disabled')).toBeNull();
    await vi.waitFor(() => expect(page.button('Misread it')!.getAttribute('aria-disabled')).toBe('false'), 5000);
    expect(chosen(page.element)).toBe('✓ Misread it');
    expect(alert()).toBeNull();

    replies.mistake = offline;
    page.button('Rushed')!.click();
    await vi.waitFor(() => expect(page.element.textContent).toContain('Your choice may not be saved.'), 5000);
    expect(chosen(page.element)).toBeUndefined();
    expect(alert()).not.toBeNull();
    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
  }, 15_000);

  test('a refresh shows the reason she chose, and a right answer asks nothing', async () => {
    replies.session = () =>
      Response.json(quizWith(3, { feedback: { 'q-1': { ...wrong, reason: 'guessed' }, 'q-2': { ...right, reason: 'guessed' } } }));
    const page = await open('/practice/s-1?q=q-1');
    await vi.waitFor(() => expect(chosen(page.element)).toBe('✓ Guessed'));
    await page.router.navigateByUrl('/');
    await page.router.navigateByUrl('/practice/s-1?q=q-2');
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    expect(page.element.querySelector('app-miss-reason')).toBeNull();
  });
});

describe('"Report a problem"', () => {
  async function openForm() {
    const page = await open();
    await vi.waitFor(() => expect(page.button('Report a problem')).toBeDefined());
    page.button('Report a problem')!.click();
    await vi.waitFor(() => expect(page.element.querySelector('form')).not.toBeNull());
    const form = page.element.querySelector('app-report-problem')!;
    const choose = (label: string) =>
      [...form.querySelectorAll('label')].find((l) => l.textContent!.includes(label))!.querySelector('input')!.click();
    return { ...page, form, choose, note: form.querySelector('textarea')! };
  }

  test('sends the reason and note, and after a failure the same id and text', async () => {
    const page = await openForm();
    expect(document.activeElement).toBe(page.form.querySelector('legend'));
    expect([...page.form.querySelectorAll('fieldset label')].map((l) => l.textContent!.trim())).toEqual([
      'The answer seems wrong', 'The question is unclear', "It doesn't display well", 'Something else',
    ]);
    page.button('Send')!.click();
    await vi.waitFor(() => expect(page.form.querySelector('[role=alert]')!.textContent).toContain('Choose one'));
    expect(sent.some((s) => s.url === '/api/reports')).toBe(false);

    replies.report = refused('invalid', 400);
    page.choose('unclear');
    page.note.value = 'Two are right.';
    page.button('Send')!.click();
    page.button('Send')!.click();
    await vi.waitFor(() => expect(page.form.textContent).toContain('r-1'));
    expect(page.note.value).toBe('Two are right.');
    replies.report = () => new Response(null, { status: 204 });
    page.button('Send')!.click();
    await vi.waitFor(() => expect(page.form.textContent!.trim()).toBe('Your report was sent.'));
    expect(document.activeElement).toBe(page.form.querySelector('p'));

    const reports = sent.filter((s) => s.url === '/api/reports').map((s) => s.body as NewReport);
    expect(reports).toHaveLength(2);
    expect(reports[1]).toEqual(reports[0]);
    expect(reports[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), questionId: 'q-1', version: 1, reason: 'unclear', note: 'Two are right.',
    });
  });

  test('a changed report gets a new id, because the one before may have been saved', async () => {
    const page = await openForm();
    const reports = () => sent.filter((s) => s.url === '/api/reports').map((s) => s.body as NewReport);
    const send = async () => {
      const count = reports().length;
      page.button('Send')!.click();
      await vi.waitFor(() => expect(reports()).toHaveLength(count + 1));
      await pause(); // until the refusal is on the screen
      expect(page.form.textContent).toContain('r-1');
    };
    replies.report = refused('invalid', 400);
    page.choose('unclear');
    page.note.value = 'First';
    await send();
    await send();
    page.note.value = 'Second';
    await send();
    page.choose('Something else');
    await send();
    page.button('Cancel')!.click();
    await vi.waitFor(() => expect(page.button('Report a problem')).toBeDefined());
    page.button('Report a problem')!.click();
    await vi.waitFor(() => expect(page.form.querySelector('textarea')).not.toBeNull());
    page.choose('unclear');
    page.form.querySelector('textarea')!.value = 'Third';
    await send();
    expect(reports().map((r) => r.note)).toEqual(['First', 'First', 'Second', 'Second', 'Third']);
    const ids = reports().map((r) => r.id);
    expect(ids[1]).toBe(ids[0]);
    expect(new Set(ids).size).toBe(4);
  });

  test('"Cancel" waits while a report is being sent, so its reply cannot wipe a second one', async () => {
    const page = await openForm();
    let answer!: (response: Response) => void;
    replies.report = () => new Promise((resolve) => (answer = resolve));
    page.choose('unclear');
    page.button('Send')!.click();
    await vi.waitFor(() => expect(page.button('Cancel')!.getAttribute('aria-disabled')).toBe('true'));
    page.button('Cancel')!.click();
    await pause();
    expect(page.form.querySelector('form')).not.toBeNull();
    answer(new Response(null, { status: 204 }));
    await vi.waitFor(() => expect(page.form.textContent!.trim()).toBe('Your report was sent.'));
  });

  test('"Cancel" closes it, answering keeps it open, and the next question has a new one', async () => {
    const page = await openForm();
    page.button('Cancel')!.click();
    await vi.waitFor(() => expect(document.activeElement).toBe(page.button('Report a problem')));
    page.button('Report a problem')!.click();
    await vi.waitFor(() => expect(page.form.querySelector('textarea')).not.toBeNull());
    page.form.querySelector('textarea')!.value = 'Half a note';
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.button('Next question')).toBeDefined());
    expect(page.form.querySelector('textarea')!.value).toBe('Half a note');
    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    expect(page.element.querySelector('form')).toBeNull();
    expect(page.button('Report a problem')).toBeDefined();
  });
});

describe('the short result and "Explain more"', () => {
  const wrong: Feedback = { ...right, correct: false, chosen: 1, xp: 0 };
  const reason = (element: HTMLElement) => element.querySelector('app-result-panel .reason')?.textContent;

  test('it gives the reason of the right option after a right answer, and of her own after a miss', async () => {
    const page = await answered();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(reason(page.element)).toBe('Reason 3');
    expect(page.element.querySelector('app-miss-reason, app-explanation')).toBeNull();
    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    expect(page.status()).toBe('');
    replies.answer = () => Response.json(wrong);
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.status()).toBe('Not correct. The correct answer is: Option 3'));
    expect(reason(page.element)).toBe('Reason 1');
    expect(page.element.querySelectorAll('app-miss-reason button')).toHaveLength(4);
  });

  test('"Explain more" moves the focus to the explanation, keeps her reason, and the next question starts closed', async () => {
    replies.answer = () => Response.json(wrong);
    const page = await answered();
    await vi.waitFor(() => expect(page.button('Misread it')).toBeDefined());
    const reasons = page.element.querySelector('app-miss-reason');
    page.button('Misread it')!.click();
    page.button('Explain more')!.click();
    await vi.waitFor(() => expect(document.activeElement?.localName).toBe('app-explanation'));
    expect(document.activeElement!.getAttribute('aria-label')).toBe('Explanation');
    expect(page.element.querySelector('app-miss-reason')).toBe(reasons);
    expect(reasons!.querySelector('[aria-pressed=true]')!.textContent).toContain('Misread it');
    expect(page.button('Explain more')).toBeUndefined();
    expect(reason(page.element)).toBeUndefined();
    expect(sent.filter((s) => s.url.startsWith('/api/mistakes'))).toHaveLength(1);

    page.button('Next question')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('Question 2 of 3'));
    page.button('Option 3')!.click();
    await vi.waitFor(() => expect(page.button('Explain more')).toBeDefined());
    expect(page.element.querySelector('app-explanation')).toBeNull();
  });
});

describe('the results', () => {
  const results = (element: HTMLElement) => element.querySelector('app-results')?.textContent;

  test('they show the cards of this visit, and none after the practice is opened again', async () => {
    const paid: Feedback = { ...right, xp: 30, card: 'cracked' };
    replies.session = () => Response.json(quizWith(1));
    replies.answer = () => Response.json(paid);
    replies.finish = () => Response.json({ answered: 1, correct: 1 });
    const page = await answered();
    await vi.waitFor(() => expect(page.button('See results')).toBeDefined());
    page.button('See results')!.click();
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 1'));
    expect(results(page.element)).toContain('+30 XP');
    expect(results(page.element)).toContain('1 card cracked');

    replies.session = () => Response.json(quizWith(1, { feedback: { 'q-1': paid }, finishedAt: '2027-01-05T00:00:00.000Z' }));
    await page.router.navigateByUrl('/');
    await page.router.navigateByUrl('/practice/s-1');
    await vi.waitFor(() => expect(page.heading()).toBe('You got 1 of 1'));
    expect(results(page.element)).toContain('+30 XP');
    expect(results(page.element)).not.toContain('card cracked');
  });

  test('without an answer there are no dots and no sentence', async () => {
    replies.session = () => Response.json(quizWith(1, { finishedAt: '2027-01-05T00:00:00.000Z' }));
    replies.finish = () => Response.json({ answered: 0, correct: 0 });
    const page = await open();
    await vi.waitFor(() => expect(page.heading()).toBe('Nothing left to practise here'));
    expect(page.element.querySelector('app-results')).toBeNull();
  });
});

test('outside a lesson, the score leads to Today and to the notebook', async () => {
  replies.session = () => Response.json(quizWith(3, { finishedAt: '2027-01-05T00:00:00.000Z' }));
  const { element, heading } = await open();
  await vi.waitFor(() => expect(heading()).toBe('You got 1 of 2'));
  expect([...element.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['Back to Today', '/'], ['Mistake Notebook', '/mistakes'],
  ]);
});

describe('Today', () => {
  const other: NewAnswer = { id: 'other-id', questionId: 'q-9', chosen: 1, ms: 5 };
  const keep = (sessionId: string, answer: NewAnswer) => localStorage.setItem(`unsent:${sessionId}`, JSON.stringify(answer));
  /** Opens it with these replies to the answers of each session. The reviews due fall with each answer that is saved. */
  async function opened(answers: Record<string, Reply>) {
    let due = 5;
    let counts = 0;
    const moments: Moment[] = [];
    TestBed.inject(Moments).listen((moment) => moments.push(moment));
    const reply = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/today') return counts++, Response.json({ open: null, due, plan });
      const id = /^\/api\/sessions\/(.+)\/answers$/.exec(url)?.[1];
      if (!id) return reply(url, init);
      sent.push({ url, body: JSON.parse(init!.body as string) });
      const response = await answers[id]!();
      if (response.ok) due--;
      return response;
    });
    await TestBed.inject(Session).load();
    const page = await open('/');
    return { ...page, moments, counts: () => counts, bodies: () => sent.filter((s) => s.url.endsWith('/answers')) };
  }

  test('sends a kept answer again without its review, shows at once, and then counts again', async () => {
    keep('s-1', kept);
    let answer!: (response: Response) => void;
    const page = await opened({ 's-1': () => new Promise((resolve) => (answer = resolve)) });
    await vi.waitFor(() => expect(page.button('Start 5 reviews')).toBeDefined()); // it doesn't wait
    const mixed = page.button('Mixed practice');
    expect(page.bodies()).toEqual([{ url: '/api/sessions/s-1/answers', body: kept }]);
    answer(Response.json({ ...right, xp: 10, card: 'cracked' }));
    await vi.waitFor(() => expect(page.button('Start 4 reviews')).toBeDefined());
    expect(page.button('Mixed practice')).toBe(mixed);
    expect(localStorage).toHaveLength(0);
    expect(page.counts()).toBe(2);
    expect(page.moments).toEqual([]);
    expect(sent.map((s) => s.url)).toEqual(['/api/sessions/s-1/answers']); // no session is opened or finished
  });

  test('an answer of the starting test counts there, once it is sent', async () => {
    keep('s-1', kept);
    let answered = 11;
    const reply = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (url === '/api/today')
        return Response.json({ open: null, due: 0, diagnostic: { id: 's-1', answered, total: 40, finished: false }, plan });
      if (url === '/api/sessions/s-1/answers') answered++;
      return reply(url, init);
    });
    await TestBed.inject(Session).load();
    const page = await open('/');
    await vi.waitFor(() => expect(page.button('Continue the starting test (12 of 40 answered)')).toBeDefined());
    expect(answersSent()).toEqual([kept]);
    expect(localStorage).toHaveLength(0);
  });

  test.each([
    ['invalid', 400, 0], ['question_withdrawn', 409, 0], ['session_finished', 409, 0],
    ['not_found', 404, 1], // the practice of another person on this browser, whose answer waits for them
    ['not_member', 403, 1],
  ] as const)('a kept answer that gets "%s" shows nothing, and the next one still goes out', async (code, status, left) => {
    keep('s-1', kept);
    keep('s-2', other);
    const page = await opened({ 's-1': refused(code, status), 's-2': () => Response.json(right) });
    await vi.waitFor(() => expect(page.button('Start 4 reviews')).toBeDefined());
    expect(localStorage.getItem('unsent:s-1')).toBe(left ? JSON.stringify(kept) : null);
    expect(localStorage).toHaveLength(left);
    expect(page.element.querySelector('[role=alert]')).toBeNull();
    expect(page.heading()).toBe('Today');
  });

  test('without a connection it stays, silently, and goes out the next time Today opens', async () => {
    keep('s-1', kept);
    let reply: Reply = offline;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const page = await opened({ 's-1': () => reply() });
    await vi.advanceTimersByTimeAsync(10_000);
    vi.useRealTimers();
    expect(page.bodies()).toHaveLength(4);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(kept);
    expect(page.element.querySelector('[role=alert]')).toBeNull();
    expect(page.counts()).toBe(1);
    reply = () => Response.json(right);
    await page.router.navigateByUrl('/practice');
    await page.router.navigateByUrl('/');
    await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    expect(page.bodies().map((s) => s.body)).toEqual(Array(5).fill(kept));
  });

  test('if it is saved while she continues that practice, the player still shows its result', async () => {
    keep('s-1', kept);
    let load!: () => void;
    replies.session = () => new Promise((resolve) => (load = () => resolve(Response.json(quizWith(3))))); // read before the save
    let save!: () => void;
    let first = true;
    const page = await opened({
      's-1': () => {
        if (!first) return Response.json(right);
        first = false;
        return new Promise((resolve) => (save = () => resolve(Response.json(right))));
      },
    });
    await vi.waitFor(() => expect(page.bodies()).toHaveLength(1));
    void page.router.navigateByUrl('/practice/s-1');
    await vi.waitFor(() => expect(load).toBeDefined());
    save();
    await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    load();
    await vi.waitFor(() => expect(page.status()).toBe('Correct'));
    expect(page.heading()).toBe('Question 2 of 3');
    expect(page.bodies().map((s) => s.body)).toEqual([kept, kept]);
    expect(localStorage).toHaveLength(0);
  });

  async function show(today: Reply) {
    const reply = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => (url === '/api/today' ? today() : reply(url, init)));
    await TestBed.inject(Session).load();
    return open('/');
  }

  test('offers the open practice below the tiles, if something else comes first', async () => {
    const { element } = await show(() => Response.json({ open: { id: 's-9', answered: 3, total: 10 }, due: 1, plan }));
    const link = () => element.querySelector('.tiles')!.closest('.halves')!.nextElementSibling!.querySelector('a')!;
    await vi.waitFor(() => expect(link().textContent!.trim()).toBe('Continue your practice (3 of 10 answered)'));
    expect(link().getAttribute('href')).toBe('/practice/s-9');
  });

  test('offers the due reviews before the open practice, and only when there are some', async () => {
    const { element, button } = await show(() => Response.json({ open: { id: 's-9', answered: 3, total: 10 }, due: 5, plan }));
    await vi.waitFor(() => expect(button('Start 5 reviews')).toBeDefined());
    expect([...element.querySelectorAll('button, a')].map((e) => e.textContent!.trim())).toEqual([
      'Start 5 reviews', 'Mixed practice', 'Choose a topic', 'Mistake Notebook',
      'Continue your practice (3 of 10 answered)', 'Sign out',
    ]);
    button('Start 5 reviews')!.click();
    await vi.waitFor(() => expect(sent.find((s) => s.url === '/api/sessions')!.body).toMatchObject({ kind: 'review', count: 5 }));
  });

  test('without an open practice, or if the request fails, there is no such link', async () => {
    for (const reply of [() => Response.json({ open: null, due: 0, plan }), refused('invalid', 400)]) {
      const { element } = await show(reply);
      await pause();
      expect(element.querySelectorAll('a')).toHaveLength(2); // the topics and the notebook
      expect(element.querySelectorAll('app-start-practice')).toHaveLength(1);
      expect(element.querySelector('[role=alert]')).toBeNull();
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
    }
  });

  test('a token that is refused shows sign-in', async () => {
    await show(refused('signed_out', 401));
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
  });
});
