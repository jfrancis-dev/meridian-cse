import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PublicQuestion } from '../../../../shared/question';
import type { Feedback, NewAnswer, QuizSession, SessionResult, TopicList } from '../../../../shared/quiz';
import { routes } from '../app.routes';
import { Moments } from '../moments';
import { Session } from '../session';
import { StartPractice } from './start-practice';

const question = (n: number): PublicQuestion => ({
  id: `q-${n}`, version: 1, topic: 'logic', skill: 'logic-x', stem: `Stem ${n}`, stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const quiz: QuizSession = { id: 's-1', kind: 'practice', finishedAt: null, questions: [1, 2, 3].map(question), feedback: {} };
/** Position 3 is right in every question. */
const feedbackTo = (chosen: number): Feedback => ({
  correct: chosen === 3, chosen, answer: 3, solution: 'Because of **this**.', trap: 'likely-not-proven', xp: 0, card: null, review: null, reason: null,
  rationales: { 1: 'Reason 1', 2: 'Reason 2', 3: 'Reason 3', 4: 'Reason 4' },
  source: { title: 'The source', url: 'https://example.com/a', locator: 'Section 2' },
});
const refused = (error: string, status: number) => Response.json({ error, requestId: 'r-1' }, { status });

/** Answers every request with `reply`, except for sign-in and Today, and collects the bodies sent. */
function fakeServer(reply: (url: string, count: number) => Response | Promise<Response>) {
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    sent.push({ url, body: init?.body ? JSON.parse(init.body as string) : null });
    return reply(url, sent.length);
  });
  return sent;
}

beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

async function open(url: string) {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  const status = () => element.querySelector('app-result-panel .status')?.textContent?.trim();
  return { harness, element, button, status, heading: () => element.querySelector('h1')?.textContent };
}

describe('the start button', () => {
  async function show(inputs: object = { topic: 'logic', label: 'Logic' }) {
    const fixture = TestBed.createComponent(StartPractice);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, navigate, element, button: element.querySelector('button')! };
  }

  test('after a failure it shows the request id, and tries again with the same session id', async () => {
    const sent = fakeServer((_url, count) => (count === 1 ? refused('unavailable', 503) : Response.json(quiz)));
    const { navigate, element, button } = await show();
    button.click();
    await vi.waitFor(() => expect(element.textContent).toContain('r-1'));
    expect(element.querySelector('[role=alert]')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();

    button.click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalled());
    const { id } = sent[0]!.body as { id: string };
    expect(sent).toEqual([1, 2].map(() => ({ url: '/api/sessions', body: { id, kind: 'practice', topic: 'logic', count: 10 } })));
    expect(navigate).toHaveBeenCalledWith(['/practice', id]);
    await vi.waitFor(() => expect(element.textContent).not.toContain('r-1'));
  });

  test('the starting test asks for 40, and opens the one that the server returns', async () => {
    const sent = fakeServer(() => Response.json({ ...quiz, kind: 'diagnostic' }));
    const { navigate, button } = await show({ kind: 'diagnostic' });
    button.click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/practice', 's-1']));
    expect(sent.map((s) => s.body)).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), kind: 'diagnostic', count: 40 }]);
  });

  test('a second tap while it is busy does nothing', async () => {
    let answer!: (response: Response) => void;
    const sent = fakeServer(() => new Promise((resolve) => (answer = resolve)));
    const { navigate, button } = await show();
    button.click();
    button.click();
    await vi.waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
    button.click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    answer(Response.json(quiz));
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
  });

  test('while one practice is opening, another button starts nothing; leaving frees them', async () => {
    const answers: ((response: Response) => void)[] = [];
    const sent = fakeServer(() => new Promise((resolve) => answers.push(resolve)));
    const [first, second] = [await show(), await show()];
    first.button.click();
    second.button.click();
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    await second.fixture.whenStable();
    expect(second.button.getAttribute('aria-disabled')).toBe('true');
    expect(second.button.textContent).toContain('Logic');
    second.button.click();

    first.fixture.destroy(); // she left before the answer came
    await second.fixture.whenStable();
    expect(second.button.getAttribute('aria-disabled')).toBe('false');
    second.button.click();
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    answers[0]!(Response.json(quiz)); // the late answer does not free the second one
    await new Promise((resolve) => setTimeout(resolve, 20));
    first.button.click();
    second.button.click();
    expect(sent).toHaveLength(2);
    answers[1]!(Response.json(quiz));
    await vi.waitFor(() => expect(second.button.getAttribute('aria-disabled')).toBe('false'));
    expect(second.navigate).toHaveBeenCalledTimes(1);
  });

  test('it does not pull her away from a screen she opened in the meantime', async () => {
    let answer!: (response: Response) => void;
    fakeServer(() => new Promise((resolve) => (answer = resolve)));
    const { fixture, navigate, button } = await show();
    button.click();
    await vi.waitFor(() => expect(answer).toBeDefined());
    fixture.destroy();
    answer(Response.json(quiz));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(navigate).not.toHaveBeenCalled();
  });

  test('a token that is refused shows sign-in', async () => {
    fakeServer(() => refused('signed_out', 401));
    const { element, button } = await show();
    button.click();
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
    expect(element.querySelector('[role=alert]')).toBeNull();
  });
});

describe('the player', () => {
  test.each([
    ['', 2], ['?q=q-1', 1], ['?q=q-2', 2], ['?q=q-3', 3], ['?q=q-99', 2], ['?q=3', 2], ['?q=', 2],
  ])('with question 1 answered, the address "%s" opens question %i', async (query, number) => {
    fakeServer(() => Response.json({ ...quiz, feedback: { 'q-1': feedbackTo(3) } }));
    const { element, heading } = await open(`/practice/s-1${query}`);
    await vi.waitFor(() => expect(heading()).toBe(`Question ${number} of 3`));
    expect(element.querySelector('.stem')!.textContent).toBe(`Stem ${number}`);
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(`/practice/s-1?q=q-${number}`));
  });

  test('a tap sends the answer once, each new question starts without a choice, and the last leads to the score', async () => {
    const sent = fakeServer((url, count) =>
      url.endsWith('/finish') ? Response.json({ answered: 3, correct: 2 })
        : url.endsWith('/answers') ? Response.json(feedbackTo(count === 2 ? 1 : 3)) : Response.json(quiz),
    );
    const { element, button, status, heading } = await open('/practice/s-1?q=q-2');
    await vi.waitFor(() => expect(heading()).toBe('Question 2 of 3'));
    expect(button('Next question')).toBeUndefined();
    expect(status()).toBe('');
    button('Option 1')!.click();
    button('Option 1')!.click();
    button('Option 4')!.click();
    await vi.waitFor(() => expect(status()).toBe('Not correct. The correct answer is: Option 3'));
    expect(localStorage).toHaveLength(0);
    button('Next question')!.click();
    await vi.waitFor(() => expect(heading()).toBe('Question 1 of 3')); // the first without an answer
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/practice/s-1?q=q-1'));
    expect(element.querySelector('[aria-pressed=true]')).toBeNull();
    expect(status()).toBe('');
    button('Option 3')!.click();
    await vi.waitFor(() => expect(status()).toBe('Correct'));
    button('Next question')!.click();
    await vi.waitFor(() => expect(heading()).toBe('Question 3 of 3'));
    button('Option 3')!.click();
    await vi.waitFor(() => expect(button('See results')).toBeDefined());
    expect(button('Next question')).toBeUndefined();
    expect(element.querySelector('a.main')).toBeNull();
    button('See results')!.click();
    button('See results')!.click();
    await vi.waitFor(() => expect(heading()).toBe('You got 2 of 3'));
    expect(element.querySelector('a')!.getAttribute('href')).toBe('/');

    const answers = sent.filter((s) => s.url === '/api/sessions/s-1/answers').map((s) => s.body as NewAnswer);
    expect(answers).toEqual([['q-2', 1], ['q-1', 3], ['q-3', 3]].map(([questionId, chosen]) => ({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/), questionId, chosen, ms: expect.any(Number),
    })));
    expect(new Set(answers.map((a) => a.id)).size).toBe(3);
    expect(answers.every((a) => Number.isInteger(a.ms) && a.ms >= 0)).toBe(true);
    expect(sent.filter((s) => s.url.endsWith('/finish'))).toHaveLength(1);
  });

  test('the explanation has her reason, the solution, the trap, the other wrong options and the source', async () => {
    fakeServer(() => Response.json({ ...quiz, feedback: { 'q-1': feedbackTo(1), 'q-2': feedbackTo(3) } }));
    const { element, button, heading } = await open('/practice/s-1?q=q-1');
    await vi.waitFor(() => expect(heading()).toBe('Question 1 of 3'));
    button('Explain more')!.click();
    await vi.waitFor(() => expect(element.querySelector('app-explanation')).not.toBeNull());
    const text = (selector: string) =>
      [...element.querySelectorAll(`app-explanation ${selector}`)].map((e) => e.textContent!.trim());
    expect(text('section :is(h2, p)')).toEqual([
      'Why your answer is wrong', 'Reason 1',
      'Why the correct answer is right', 'Reason 3', 'Because of this.', 'The trap: likely not proven',
    ]);
    expect(text('li :is(strong, p)')).toEqual(['Option 4', 'Reason 4', 'Option 2', 'Reason 2']);
    const link = element.querySelector('app-explanation a')!;
    expect(['href', 'target', 'rel'].map((name) => link.getAttribute(name))).toEqual([
      'https://example.com/a', '_blank', 'noopener',
    ]);
    expect(element.textContent).toContain('The source, Section 2');

    await TestBed.inject(Router).navigateByUrl('/'); // a correct answer has three wrong options left
    await TestBed.inject(Router).navigateByUrl('/practice/s-1?q=q-2');
    await vi.waitFor(() => expect(heading()).toBe('Question 2 of 3'));
    button('Explain more')!.click();
    await vi.waitFor(() => expect(element.querySelector('app-explanation')).not.toBeNull());
    expect(text('li p')).toEqual(['Reason 1', 'Reason 4', 'Reason 2']);
    expect(text('section :is(h2, p)')).toEqual([
      'Why the correct answer is right', 'Reason 3', 'Because of this.', 'The trap: likely not proven',
    ]);
    expect(button('Next question')).toBeDefined();
  });

  test('a solution that repeats the reason of the correct answer shows once', async () => {
    fakeServer(() => Response.json({ ...quiz, feedback: { 'q-1': { ...feedbackTo(3), solution: 'Reason 3', trap: null } } }));
    const { element, button, heading } = await open('/practice/s-1?q=q-1');
    await vi.waitFor(() => expect(heading()).toBe('Question 1 of 3'));
    button('Explain more')!.click();
    await vi.waitFor(() => expect(element.querySelector('app-explanation')).not.toBeNull());
    expect([...element.querySelectorAll('app-explanation section p')].map((p) => p.textContent)).toEqual(['Reason 3']);
  });

  test('a finished practice, or one with every question answered, shows its score', async () => {
    const all = Object.fromEntries(quiz.questions.map((q) => [q.id, feedbackTo(3)]));
    for (const [query, session] of [
      ['?q=q-1', { ...quiz, finishedAt: '2027-01-05T00:00:00.000Z' }], ['', { ...quiz, feedback: all }],
    ] as const) {
      const sent = fakeServer((url) => Response.json(url.endsWith('/finish') ? { answered: 3, correct: 3 } : session));
      const { heading } = await open(`/practice/s-1${query}`);
      await vi.waitFor(() => expect(heading()).toBe('You got 3 of 3'));
      expect(sent.map((s) => s.url)).toEqual(['/api/sessions/s-1', '/api/sessions/s-1/finish']);
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
    }
  });

  test('the starting test ends with each subtest', async () => {
    const subtests = [{ id: 'verbal', name: 'Verbal Ability', answered: 3, correct: 2 }];
    fakeServer((url) => Response.json(url.endsWith('/finish')
      ? { answered: 3, correct: 2, subtests } : { ...quiz, kind: 'diagnostic', finishedAt: '2027-01-05T00:00:00.000Z' }));
    const { element, heading } = await open('/practice/s-1');
    await vi.waitFor(() => expect(heading()).toBe('You got 2 of 3'));
    expect(element.textContent).toContain('Verbal Ability: 2 of 3');
  });

  describe('of a boss', () => {
    /** 10 questions with an answer to each letter: r is right, w is wrong. */
    const bossWith = (letters: string, finishedAt: string | null = null): QuizSession => {
      const questions = Array.from({ length: 10 }, (_, i) => question(i + 1));
      const feedback = Object.fromEntries([...letters].map((letter, i) => [`q-${i + 1}`, { ...feedbackTo(letter === 'r' ? 3 : 1), xp: letter === 'r' ? 10 : 0 }]));
      return { id: 's-1', kind: 'boss', finishedAt, questions, feedback };
    };
    const ended = (answered: number, correct: number): SessionResult => ({
      answered, correct, boss: { topic: { id: 'logic', name: 'Logic' }, won: correct >= 8, xp: correct >= 8 ? 75 : 0 },
    });
    async function play(session: QuizSession, result: SessionResult) {
      const reports: string[] = [];
      TestBed.inject(Moments).listen(({ kind }) => reports.push(kind));
      fakeServer((url) => Response.json(url.endsWith('/finish') ? result : url.endsWith('/answers') ? feedbackTo(3) : session));
      const page = await open('/practice/s-1');
      const lines = () => [...page.element.querySelectorAll('app-results p')].map((p) => p.textContent!.trim());
      return { ...page, lines, beaten: () => reports.filter((kind) => kind === 'bossBeaten').length };
    }

    test('counts the hits in the place of the bar, also after a refresh, and goes on to question 10', async () => {
      const page = await play(bossWith('rrrrrrrr'), ended(10, 9));
      await vi.waitFor(() => expect(page.heading()).toBe('Question 9 of 10'));
      const top = () => page.element.querySelector('.top')!.textContent!.replace(/\s+/g, ' ');
      expect(top()).toContain('Hits: 8');
      expect(page.element.querySelector('.top .bar')).toBeNull();
      page.button('Option 3')!.click();
      await vi.waitFor(() => expect(page.status()).toBe('Correct'));
      expect(top()).toContain('Hits: 9');
      expect(page.button('Next question')).toBeDefined();
      expect(page.element.textContent).not.toMatch(/to go|left|almost|lives/i);
      expect(page.beaten()).toBe(0);
    });

    test('that she beats reports it once, and says that the topic shines', async () => {
      const page = await play(bossWith('rrwrrwrrrr'), ended(10, 8));
      await vi.waitFor(() => expect(page.heading()).toBe('You beat the boss'));
      expect(page.lines()).toEqual(['+155 XP', 'Best run: 4 in a row', '8 of 10 right. Logic now shines on your Path.']);
      expect(page.beaten()).toBe(1);
      const links = [...page.element.querySelectorAll('main > a')].map((a) => [a.textContent, a.getAttribute('href'), a.className]);
      expect(links).toEqual([['Back to the Path', '/path', 'main'], ['Mistake Notebook', '/mistakes', '']]);
    });

    test('that she beat before reports nothing when it is opened again', async () => {
      const page = await play(bossWith('rrwrrwrrrr', '2027-01-05T00:00:00.000Z'), ended(10, 8));
      await vi.waitFor(() => expect(page.heading()).toBe('You beat the boss'));
      expect(page.beaten()).toBe(0);
    });

    test.each([
      ['rrrrrrwwww', 10, 6, '8 right answers beat this boss. You lost nothing: your misses are cards now, and you can try again from the next day on.'],
      ['rrrrrrrww', 9, 7, "A question was withdrawn, so this try doesn't count. You can start again now."],
    ])('with the answers %s is lost, without a word about how near it was', async (letters, answered, correct, sentence) => {
      const boss = bossWith(letters);
      const page = await play({ ...boss, questions: boss.questions.slice(0, answered) }, ended(answered, correct));
      await vi.waitFor(() => expect(page.heading()).toBe(`You got ${correct} of ${answered}`));
      expect(page.lines()).toEqual([`+${correct}0 XP`, `Best run: ${correct} in a row`, sentence]);
      expect(page.beaten()).toBe(0);
      expect(page.element.textContent).not.toMatch(/almost|close|only|more hit/i);
    });

    test('without any answer says so, and leads back to the Path', async () => {
      const page = await play({ ...bossWith(''), questions: [] }, { answered: 0, correct: 0 });
      await vi.waitFor(() => expect(page.heading()).toBe('Nothing left to practise here'));
      expect(page.element.querySelector('a.main')!.getAttribute('href')).toBe('/path');
    });
  });

  test('a session that is not hers leads to Today', async () => {
    fakeServer(() => refused('not_found', 404));
    await open('/practice/s-1');
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/'));
  });

  test.each([['not_found', 404], ['signed_out', 401]] as const)(
    'a late "%s" does not pull her away from a screen she opened in the meantime',
    async (error, status) => {
      const answers: ((response: Response) => void)[] = [];
      fakeServer((url) =>
        url === '/api/topics' ? Response.json({ topics: [] }) : new Promise((resolve) => answers.push(resolve)),
      );
      const { heading } = await open('/practice/s-1');
      await vi.waitFor(() => expect(answers).toHaveLength(1));
      await TestBed.inject(Router).navigateByUrl('/practice');
      answers[0]!(refused(error, status));
      if (status === 401) {
        await vi.waitFor(() => expect(answers).toHaveLength(2)); // once more, with a new token
        answers[1]!(refused(error, status));
      }
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(TestBed.inject(Router).url).toBe('/practice');
      expect(heading()).toBe('Choose a topic');
      expect(TestBed.inject(Session).state().status).not.toBe('signed-out');
    },
  );

  test('a session without questions says so', async () => {
    const sent = fakeServer((url) =>
      Response.json(url.endsWith('/finish') ? { answered: 0, correct: 0 } : { ...quiz, questions: [] }),
    );
    const { element, heading } = await open('/practice/s-1');
    await vi.waitFor(() => expect(heading()).toBe('Nothing left to practise here'));
    expect(sent.at(-1)!.url).toBe('/api/sessions/s-1/finish'); // so Today no longer offers it
    expect(element.querySelector('a')!.getAttribute('href')).toBe('/');
  });

  test('a token that is refused shows sign-in, and the address stays', async () => {
    fakeServer(() => refused('signed_out', 401));
    await open('/practice/s-1?q=q-2');
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
    expect(TestBed.inject(Router).url).toBe('/practice/s-1?q=q-2');
  });

  test('a server that fails twice shows the request id, and "Try again" loads it', async () => {
    const sent = fakeServer((_url, count) => (count <= 2 ? refused('unavailable', 503) : Response.json(quiz)));
    const { element, button, heading } = await open('/practice/s-1');
    await vi.waitFor(() => expect(element.textContent).toContain('r-1'), 3000);
    expect(sent).toHaveLength(2);
    button('Try again')!.click();
    await vi.waitFor(() => expect(heading()).toBe('Question 1 of 3'));
  });
});

test('the topic list groups topics by subtest, and leaves out those without questions', async () => {
  const topic = (id: string, subtest: string, live: number): TopicList['topics'][number] => ({
    id, name: `Topic ${id}`, subtest: { id: subtest, name: `Subtest ${subtest}` }, live, attempts: 0, accuracy: null, skills: [],
  });
  const topics = [topic('a', '1', 100), topic('b', '1', 0), topic('c', '2', 1), topic('d', '3', 0)];
  fakeServer(() => Response.json({ topics }));
  const { element } = await open('/practice');
  await vi.waitFor(() => expect(element.querySelector('h2')).not.toBeNull());
  expect(element.querySelector('h1 + a')!.getAttribute('href')).toBe('/');
  expect([...element.querySelectorAll('h2, button')].map((e) => e.textContent!.trim())).toEqual([
    'Subtest 1', 'Topic a (100\u00a0questions)', 'Subtest 2', 'Topic c (1\u00a0question)',
  ]);
});
