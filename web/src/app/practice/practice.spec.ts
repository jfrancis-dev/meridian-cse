import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { PublicQuestion } from '../../../../shared/question';
import type { QuizSession, TopicList } from '../../../../shared/quiz';
import { routes } from '../app.routes';
import { Session } from '../session';
import { StartPractice } from './start-practice';

const question = (n: number): PublicQuestion => ({
  id: `q-${n}`, version: 1, topic: 'logic', skill: 'logic-x', stem: `Stem ${n}`, stimulus: null,
  options: ([3, 1, 4, 2] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const quiz: QuizSession = { id: 's-1', kind: 'practice', finishedAt: null, questions: [1, 2, 3].map(question) };
const refused = (error: string, status: number) => Response.json({ error, requestId: 'r-1' }, { status });

/** Answers every request that is not about signing in with `reply`, and collects the bodies sent. */
function fakeServer(reply: (url: string, count: number) => Response | Promise<Response>) {
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: 't' });
    if (url === '/api/me') return Response.json({ examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 });
    sent.push({ url, body: init?.body ? JSON.parse(init.body as string) : null });
    return reply(url, sent.length);
  });
  return sent;
}

beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] }));
afterEach(() => vi.unstubAllGlobals());

async function open(url: string) {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  return { harness, element, button, heading: () => element.querySelector('h1')?.textContent };
}

describe('the start button', () => {
  async function show() {
    const fixture = TestBed.createComponent(StartPractice);
    fixture.componentRef.setInput('topic', 'logic');
    fixture.componentRef.setInput('label', 'Logic');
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
    ['', 1], ['?q=2', 2], ['?q=3', 3], ['?q=99', 3], ['?q=0', 1], ['?q=-4', 1], ['?q=two', 1], ['?q=', 1], ['?q=Infinity', 3],
  ])('the address "%s" opens question %i', async (query, number) => {
    fakeServer(() => Response.json(quiz));
    const { element, heading } = await open(`/practice/s-1${query}`);
    await vi.waitFor(() => expect(heading()).toBe(`Question ${number} of 3`));
    expect(element.querySelector('.stem')!.textContent).toBe(`Stem ${number}`);
  });

  test('each new question starts without a choice, and the last one leads back to Today', async () => {
    fakeServer(() => Response.json(quiz));
    const { harness, element, button, heading } = await open('/practice/s-1?q=2');
    await vi.waitFor(() => expect(heading()).toBe('Question 2 of 3'));
    expect(button('Next question')).toBeUndefined();
    button('Option 1')!.click();
    await harness.fixture.whenStable();
    button('Next question')!.click();
    await vi.waitFor(() => expect(heading()).toBe('Question 3 of 3'));
    expect(TestBed.inject(Router).url).toBe('/practice/s-1?q=3');
    expect(element.querySelector('[aria-pressed=true]')).toBeNull();
    expect(element.querySelector('a')).toBeNull();
    button('Option 4')!.click();
    await harness.fixture.whenStable();
    expect(button('Next question')).toBeUndefined();
    expect(element.querySelector('a')!.getAttribute('href')).toBe('/');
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
    fakeServer(() => Response.json({ ...quiz, questions: [] }));
    const { element, heading } = await open('/practice/s-1');
    await vi.waitFor(() => expect(heading()).toBe('Nothing left to practise here'));
    expect(element.querySelector('a')!.getAttribute('href')).toBe('/');
  });

  test('a token that is refused shows sign-in, and the address stays', async () => {
    fakeServer(() => refused('signed_out', 401));
    await open('/practice/s-1?q=2');
    await vi.waitFor(() => expect(TestBed.inject(Session).state()).toEqual({ status: 'signed-out' }));
    expect(TestBed.inject(Router).url).toBe('/practice/s-1?q=2');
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
  expect([...element.querySelectorAll('h2, button')].map((e) => e.textContent!.trim())).toEqual([
    'Subtest 1', 'Topic a (100\u00a0questions)', 'Subtest 2', 'Topic c (1\u00a0question)',
  ]);
});
