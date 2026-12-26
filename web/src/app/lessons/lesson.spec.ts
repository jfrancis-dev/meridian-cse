// The lesson screen and the list, with the real contents and a stubbed server.
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { LessonPlace } from '../../../../shared/lesson-progress';
import { lessons, topicNames } from '../../../../shared/lessons';
import type { NewSession, QuizSession } from '../../../../shared/quiz';
import { routes } from '../app.routes';
import { contents } from '../../lessons/contents';
import { asksOf } from './steps/gaps';
import type { HighlightStep } from './steps/highlight';
import type { Step } from './step-kinds';
import { Moments, type Moment } from '../moments';

const slug = 'must-be-true';
const address = `/lessons/${slug}`;
const placeKey = `lesson:her-id:${slug}`;
const practiceKey = `lesson-practice:her-id:${slug}:4`;
/** A sign-in token of this person. */
const tokenOf = (person: string) => `head.${btoa(JSON.stringify({ sub: person }))}.sign`;
const refused = (error: string, status: number) => () => Response.json({ error, requestId: 'r-1' }, { status });

const quiz = (id: string): QuizSession => ({
  id, kind: 'practice', finishedAt: null, feedback: {},
  questions: [1, 2, 3].map((n) => ({
    id: `q-${n}`, version: 1, topic: 'assumptions', skill: 'conclusion-must', stem: `Stem ${n}`, stimulus: null,
    options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
  })),
});

type Reply<T = void> = (value: T) => Response | Promise<Response>;
let server: { place: (LessonPlace & { slug: string }) | null; live: number; sessions: Map<string, QuizSession> };
let replies: { save: Reply; start: Reply<NewSession>; topics: Reply; list: Reply };
let sent: { method: string; url: string; body: unknown }[];
let moments: Moment['kind'][];
let person: string;

beforeEach(() => {
  localStorage.clear();
  TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding())] });
  moments = [];
  person = 'her-id';
  TestBed.inject(Moments).listen(({ kind }) => void moments.push(kind));
  sent = [];
  server = { place: null, live: 10, sessions: new Map() };
  const saved = () => new Response(null, { status: 204 });
  replies = {
    save: saved,
    start: ({ id }) => {
      if (!server.sessions.has(id)) server.sessions.set(id, quiz(id));
      return Response.json(server.sessions.get(id));
    },
    topics: () => {
      const skillsOf = { assumptions: ['conclusion-must', 'assumption-find', 'assumption-causal', 'argument-evidence'], 'word-analogy': ['analogy-worker', 'analogy-cause', 'analogy-degree'], logic: ['logic-syllogism', 'logic-conditional', 'logic-ordering'], 'basic-operations': ['operations-fraction'], 'word-problems': ['problems-percent'], 'number-sequence': ['sequence-changing'], 'data-interpretation': ['data-percent'], 'sentence-completion': ['completion-transition'], 'sentence-structure': ['structure-modifier'], 'paragraph-organization': ['organize-order'], 'word-meaning': ['meaning-context', 'meaning-roots', 'meaning-connotation', 'meaning-antonym'], 'error-recognition': ['error-agreement'], 'reading-comprehension': ['reading-inference'], constitution: ['constitution-president'], 'ra-6713': ['ethics-gifts'], 'human-rights': ['rights-concepts', 'rights-civil'], environment: ['environment-waste'] };
      const topics = Object.entries(skillsOf).map(([id, skills]) => ({ id, skills: skills.map((id) => ({ id, live: server.live })) }));
      return Response.json({ topics });
    },
    list: () => Response.json({ lessons: server.place ? [server.place] : [] }),
  };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url === '/api/auth/get-session') return Response.json({ token: tokenOf(person) });
    if (url === '/api/today') return Response.json({ open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } });
    const body = init?.body ? JSON.parse(init.body as string) : null;
    sent.push({ method: init!.method!, url, body });
    if (init!.method === 'PUT') {
      const reply = await replies.save();
      if (reply.ok) server.place = { slug: url.split('/').at(-1)!, ...body, completed: body.completed || !!server.place?.completed };
      return reply;
    }
    if (url === '/api/lessons') return replies.list();
    if (url === '/api/topics') return replies.topics();
    if (url === '/api/sessions') return replies.start(body);
    const [, , , id, action] = url.split('/');
    const session = server.sessions.get(id!)!;
    if (action === 'finish') return Response.json({ answered: 3, correct: 2 });
    return Response.json(session);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
});

const starts = () => sent.filter((s) => s.url === '/api/sessions').map((s) => s.body as NewSession);
const saves = () => sent.filter((s) => s.method === 'PUT').map((s) => s.body);
const pause = () => new Promise((resolve) => setTimeout(resolve, 20));

async function open(url = address) {
  const harness = await RouterTestingHarness.create(url);
  const element = harness.fixture.nativeElement as HTMLElement;
  document.body.append(element); // or nothing can have the focus
  const button = (name: string) => [...element.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  const press = async (name: string) => {
    await vi.waitFor(() => expect(button(name)).toBeDefined());
    button(name)!.click();
  };
  const heading = () => element.querySelector('h1')?.textContent;
  const shows = (title: string) => vi.waitFor(() => expect(heading()).toBe(title));
  return { harness, element, button, press, heading, shows, router: TestBed.inject(Router) };
}
/** Opens the lesson at this step, counted from 0. */
const openAt = (step: number, completed = false) => {
  server.place = { slug, step, completed };
  return open();
};

describe('going on', () => {
  test('shows the next step at once and saves in the background', async () => {
    let reply!: () => void;
    replies.save = () => new Promise((resolve) => (reply = () => resolve(new Response(null, { status: 204 }))));
    const page = await openAt(1);
    await page.shows('Step 2 of 7');
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    await page.press('Continue');
    await page.shows('Step 3 of 7');
    expect(document.activeElement).toBe(page.element.querySelector('h1'));
    expect(JSON.parse(localStorage.getItem(placeKey)!)).toEqual({ step: 2, completed: false });
    await vi.waitFor(() => expect(saves()).toEqual([{ step: 2, completed: false }]));
    reply();
    await vi.waitFor(() => expect(localStorage).toHaveLength(0));
    expect(moments).toEqual([]);
  });

  test('two clicks on one "Continue" move one step, also from a rule to its neighbour', async () => {
    const page = await openAt(3);
    await page.shows('Step 4 of 7');
    const button = page.button('Continue')!;
    button.click();
    button.click();
    await vi.waitFor(() => expect(page.heading()).not.toBe('Step 4 of 7'));
    button.click();
    await pause();
    expect(saves()).toEqual([{ step: 4, completed: false }]);
  });

  test('a failed save is silent, and opening the lesson again sends it first', async () => {
    replies.save = refused('unavailable', 503);
    const page = await openAt(1);
    await page.press('Continue');
    await page.shows('Step 3 of 7');
    await vi.waitFor(() => expect(saves()).toHaveLength(2), 3000); // with its automatic retry
    await pause();
    expect(page.element.querySelector('[role=alert]')).toBeNull();

    replies.save = () => new Response(null, { status: 204 });
    sent = [];
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
    await page.shows('Step 3 of 7');
    expect(sent.slice(0, 2).map((s) => s.method)).toEqual(['PUT', 'GET']);
    expect(localStorage).toHaveLength(0);
  });
});

describe('opening', () => {
  test('if it cannot load, "Try again" does', async () => {
    replies.list = refused('unavailable', 503);
    const page = await open();
    await vi.waitFor(() => expect(page.heading()).toBe('The lesson could not load'), 3000);
    replies.list = () => Response.json({ lessons: [] });
    await page.press('Try again');
    await page.shows('Step 1 of 7');
  });

  test('a saved step beyond the end opens the last one', async () => {
    const page = await openAt(50);
    await page.shows('Step 7 of 7');
  });

  test('an unknown lesson goes to the list', async () => {
    const page = await open('/lessons/no-such-lesson');
    await vi.waitFor(() => expect(page.router.url).toBe('/lessons'));
    await page.shows('Lessons');
  });
});

describe('finishing', () => {
  test('waits for the save, then reports it once, and starts at step 1 next time', async () => {
    let reply!: () => void;
    replies.save = () => new Promise((resolve) => (reply = () => resolve(new Response(null, { status: 204 }))));
    const page = await openAt(6);
    await page.press('Finish lesson');
    await vi.waitFor(() => expect(page.button('Saving…')?.getAttribute('aria-disabled')).toBe('true'));
    page.button('Saving…')!.click();
    await pause();
    expect([page.heading(), moments, saves()]).toEqual(['Step 7 of 7', [], [{ step: 0, completed: true }]]);
    reply();
    await page.shows('Lesson finished');
    await vi.waitFor(() => expect(document.activeElement).toBe(page.element.querySelector('h1')));
    expect([...page.element.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['/', '/lessons']);
    expect(moments).toEqual(['lessonDone']);

    await page.harness.navigateByUrl('/lessons');
    await vi.waitFor(() => expect(page.element.querySelector(`a[href="${address}"]`)?.textContent).toContain('✓ Done'));
    await page.harness.navigateByUrl(address);
    await page.shows('Step 1 of 7');
    expect(moments).toEqual(['lessonDone']);
  });

  test('if the save fails, it says so, and "Try again" finishes', async () => {
    const page = await openAt(6);
    await page.shows('Step 7 of 7');
    replies.save = refused('unavailable', 503);
    await page.press('Finish lesson');
    await vi.waitFor(() => expect(page.button('Try again')).toBeDefined(), 3000);
    expect(page.element.querySelector('app-problem')!.textContent).toContain('r-1');
    expect(moments).toEqual([]);
    replies.save = () => new Response(null, { status: 204 });
    await page.press('Try again');
    await page.shows('Lesson finished');
    expect(moments).toEqual(['lessonDone']);
  });

  test('if she leaves before it is saved, nothing is reported', async () => {
    let reply!: () => void;
    replies.save = () => new Promise((resolve) => (reply = () => resolve(new Response(null, { status: 204 }))));
    const page = await openAt(6);
    await page.press('Finish lesson');
    await vi.waitFor(() => expect(saves()).toHaveLength(1));
    await page.harness.navigateByUrl('/');
    reply();
    await pause();
    expect(moments).toEqual([]);
  });
});

/** Where the links "Today" of the lesson lead. */
const outOf = (element: HTMLElement) =>
  [...element.querySelectorAll('a')].filter((a) => a.textContent === '← Today').map((a) => a.getAttribute('href'));

test('"Today" is on every step until the lesson is finished, also when it cannot load', async () => {
  const page = await openAt(1);
  for (const step of [2, 3, 4]) {
    await page.shows(`Step ${step} of 7`);
    expect(outOf(page.element)).toEqual(['/']);
    if (step < 4) await page.harness.navigateByUrl('/lessons');
    server.place = { slug, step, completed: false };
    if (step < 4) await page.harness.navigateByUrl(address);
  }
  await page.press('Continue');
  await page.shows('Question 1 of 3');
  expect(outOf(page.element)).toEqual(['/']);
  await page.harness.navigateByUrl('/lessons');
  server.place = { slug, step: 6, completed: false };
  await page.harness.navigateByUrl(address);
  await page.press('Finish lesson');
  await page.shows('Lesson finished');
  expect(outOf(page.element)).toEqual([]);

  await page.harness.navigateByUrl('/lessons');
  replies.list = refused('invalid', 400);
  await page.harness.navigateByUrl(address);
  await page.shows('The lesson could not load');
  expect(outOf(page.element)).toEqual(['/']);
});

describe('a practice step', () => {
  const inPractice = (page: Awaited<ReturnType<typeof open>>) => page.shows('Question 1 of 3');

  test('shows the player, keeps its questions, and goes on from the score', async () => {
    const page = await openAt(4);
    await inPractice(page);
    expect(starts()).toEqual([{ id: expect.any(String), kind: 'practice', skill: 'conclusion-must', count: 3 }]);
    const { id } = starts()[0]!;
    expect(localStorage.getItem(practiceKey)).toBe(id);
    expect(page.element.querySelectorAll('main')).toHaveLength(1);
    await vi.waitFor(() => expect(page.router.url).toBe(`${address}?q=q-1`));

    // Coming back opens the same questions, also when they are all answered.
    server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
    await page.shows('You got 2 of 3');
    expect(starts().map((s) => s.id)).toEqual([id, id]);
    expect(page.element.textContent).not.toMatch(/Back to Today|Mistake Notebook/);
    expect(outOf(page.element)).toEqual(['/']); // the lesson is not finished yet
    await page.press('Continue');
    await page.shows('Step 6 of 7');
    expect(localStorage.getItem(practiceKey)).toBeNull();
    await vi.waitFor(() => expect(page.router.url).toBe(address));
  });

  test('with too few questions it is skipped, and no practice is made', async () => {
    server.live = 2;
    const page = await openAt(3);
    await page.press('Continue');
    await page.shows('Step 6 of 7');
    expect(starts()).toEqual([]);
    await vi.waitFor(() => expect(server.place?.step).toBe(5));
    expect(localStorage).toHaveLength(0);
  });

  test('if the last questions have just gone, it is skipped too', async () => {
    replies.start = refused('not_found', 404);
    const page = await openAt(4);
    await page.shows('Step 6 of 7');
    expect(starts()).toHaveLength(1);
    expect(localStorage.getItem(practiceKey)).toBeNull();
  });

  test('a kept practice that is not hers is replaced once', async () => {
    localStorage.setItem(practiceKey, 'old-id');
    const { start } = replies;
    replies.start = (wanted) => (wanted.id === 'old-id' ? refused('not_found', 404)() : start(wanted));
    const page = await openAt(4);
    await inPractice(page);
    expect(starts()).toHaveLength(2);
    expect(localStorage.getItem(practiceKey)).toBe(starts()[1]!.id);
  });

  test('a kept practice of another person is not opened, and stays for her', async () => {
    localStorage.setItem(practiceKey, 'her-practice');
    person = 'other-id';
    const page = await openAt(4);
    await inPractice(page);
    expect(starts().map((s) => s.id)).not.toContain('her-practice');
    expect(starts()).toHaveLength(1);
    expect(localStorage.getItem(practiceKey)).toBe('her-practice');
  });

  test('any other failure offers another try, with the same id', async () => {
    const { start } = replies;
    replies.start = refused('unavailable', 503);
    const page = await openAt(4);
    await vi.waitFor(() => expect(page.button('Try again')).toBeDefined());
    expect(page.heading()).toBe('Step 5 of 7');
    expect(page.element.querySelector('[role=alert]')).not.toBeNull();
    replies.start = start;
    await page.press('Try again');
    await inPractice(page);
    expect(new Set(starts().map((s) => s.id)).size).toBe(1);
  });
});

test('"Take it away and see" is finished by clicks, and a refresh returns to the first idea of its step', async () => {
  const page = await open('/lessons/take-it-away');
  /** Judges the ideas of one step: true for each that makes the conclusion fall. */
  const judge = async (falls: boolean[]) => {
    for (const [index, fall] of falls.entries()) {
      await vi.waitFor(() => expect(page.element.textContent).toContain(`Idea ${index + 1} of ${falls.length}`));
      await page.press('Make it false');
      await page.press(fall ? 'No, it falls' : 'Yes, it stands');
      await page.press(index < falls.length - 1 ? 'Next idea' : 'Continue');
    }
  };
  await page.shows('Step 1 of 7');
  await judge([false, true, false]);
  await page.shows('Step 2 of 7');
  await page.press('Continue');
  await page.shows('Step 3 of 7');
  await page.press('Make it false');
  await page.press('Yes, it stands');
  await page.press('Next idea');
  await vi.waitFor(() => expect(page.element.textContent).toContain('Idea 2 of 3'));
  await page.harness.navigateByUrl('/lessons');
  await page.harness.navigateByUrl('/lessons/take-it-away');
  await page.shows('Step 3 of 7');
  await judge([false, false, true]);
  await page.shows('Step 4 of 7');
  await page.press('Continue');
  await page.shows('Question 1 of 3');
  const { id, skill } = starts()[0]!;
  expect(skill).toBe('assumption-find');
  server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
  await page.harness.navigateByUrl('/lessons');
  await page.harness.navigateByUrl('/lessons/take-it-away');
  await page.shows('You got 2 of 3');
  expect(starts().map((s) => s.id)).toEqual([id, id]);
  await page.press('Continue');
  await page.shows('Step 6 of 7');
  await judge([true, false]);
  await page.shows('Step 7 of 7');
  await page.press('Finish lesson');
  await page.shows('Lesson finished');
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

describe.each(['exact-sentence', 'which-way'] as const)('%s', (slug) => {
  const steps = contents[slug];
  const address = `/lessons/${slug}`;

  test('is finished by clicks, and a refresh returns to the same step', async () => {
    const page = await open(address);
    const refresh = async () => {
      await page.harness.navigateByUrl('/lessons');
      await page.harness.navigateByUrl(address);
    };
    const practices = steps.filter(({ kind }) => kind === 'practice');
    let refreshed = false;
    for (const [index, step] of steps.entries()) {
      if (step.kind === 'practice') {
        await page.shows('Question 1 of 3');
        const { id, skill, count } = starts().at(-1)!;
        expect([skill, count]).toEqual([step.skill, step.count]);
        server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
        await refresh();
        await page.shows('You got 2 of 3');
        expect(starts().at(-1)!.id).toBe(id);
        await page.press('Continue');
        continue;
      }
      await page.shows(`Step ${index + 1} of ${steps.length}`);
      if (step.kind === 'relation') {
        const exact = step.sentences.find((s) => s.exact)!;
        await page.press(exact.text);
        await page.press('Test the pairs');
        if (!refreshed) {
          await vi.waitFor(() => expect(page.element.textContent).toContain('Pair 1 of 3'));
          await refresh();
          await page.shows(`Step ${index + 1} of ${steps.length}`);
          expect(page.element.textContent).not.toContain('Your sentence');
          await page.press(exact.text);
          await page.press('Test the pairs');
          refreshed = true;
        }
        for (const [n, pair] of step.pairs.entries()) {
          await vi.waitFor(() => expect(page.element.textContent).toContain(`Pair ${n + 1} of ${step.pairs.length}`));
          await page.press(pair.fits ? 'It fits' : 'It does not fit');
          await page.press(n < step.pairs.length - 1 ? 'Next pair' : 'Continue');
        }
      } else await page.press(index < steps.length - 1 ? 'Continue' : 'Finish lesson');
    }
    await page.shows('Lesson finished');
    expect(refreshed).toBe(true);
    expect(new Set(starts().map(({ id }) => id)).size).toBe(practices.length); // each practice has its own questions
    expect(saves().at(-1)).toEqual({ step: 0, completed: true });
    expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
  });
});

test('"Draw it before you trust it" is finished by clicks, and a refresh returns to the first part of its puzzle', async () => {
  const address = '/lessons/draw-it';
  const steps = contents['draw-it'];
  const page = await open(address);
  const refresh = async () => {
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
  };
  const says = (text: string) => vi.waitFor(() => expect(page.element.textContent).toContain(text));
  /** Taps every place, so also each one that fits. */
  const findPlaces = async () => {
    await says('Tap each place');
    page.element.querySelectorAll<HTMLElement>('.place').forEach((place) => place.click());
    await page.press('Test the conclusions');
  };
  let refreshed = 0;
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'practice') {
      await page.shows('Question 1 of 3');
      const { id, skill, count } = starts().at(-1)!;
      expect([skill, count]).toEqual(['logic-syllogism', 3]);
      server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
      await refresh();
      await page.shows('You got 2 of 3');
      expect(starts().map((s) => s.id)).toEqual([id, id]);
      await page.press('Continue');
      continue;
    }
    await page.shows(`Step ${index + 1} of 7`);
    if (step.kind === 'venn') {
      await findPlaces();
      await says('Conclusion 1 of 3');
      await refresh();
      await page.shows(`Step ${index + 1} of 7`);
      refreshed++;
      await findPlaces();
      for (const [n, { must }] of step.conclusions.entries()) {
        await says(`Conclusion ${n + 1} of 3`);
        await page.press(must ? 'Must be true' : 'Could be false');
        await page.press(n < 2 ? 'Next conclusion' : 'Continue');
      }
    } else await page.press(index < 6 ? 'Continue' : 'Finish lesson');
  }
  await page.shows('Lesson finished');
  expect(refreshed).toBe(3);
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

test('"Which way does “if” point?" is finished by clicks, and a refresh returns to the first part of its puzzle', async () => {
  const address = '/lessons/if-then';
  const steps = contents['if-then'];
  const page = await open(address);
  const refresh = async () => {
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
  };
  const says = (text: string) => vi.waitFor(() => expect(page.element.textContent).toContain(text));
  /** Flips one switch, then the other, twice: that makes all four cases. */
  const tryCases = async () => {
    await says('0 of 4 cases tried');
    for (const part of [0, 1, 0, 1]) page.element.querySelectorAll<HTMLElement>('.switch')[part]!.click();
    await page.press('Test the rule');
  };
  let refreshed = 0;
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'practice') {
      await page.shows('Question 1 of 3');
      const { id, skill, count } = starts().at(-1)!;
      expect([skill, count]).toEqual(['logic-conditional', 3]);
      server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
      await refresh();
      await page.shows('You got 2 of 3');
      expect(starts().map((s) => s.id)).toEqual([id, id]);
      await page.press('Continue');
      continue;
    }
    await page.shows(`Step ${index + 1} of 7`);
    if (step.kind === 'switch') {
      const { parts: [first, second], sightings } = step;
      const last = sightings.length;
      await tryCases();
      await says(`Sighting 1 of ${last}`);
      await refresh();
      await page.shows(`Step ${index + 1} of 7`);
      refreshed++;
      await tryCases();
      for (const [n, { part, named }] of sightings.entries()) {
        await says(`Sighting ${n + 1} of ${last}`);
        const proven = part === 0 ? `${second.name}: ${second.named}` : `${first.name}: ${first.other}`;
        await page.press((part === 0) === named ? proven : 'Can’t tell');
        await page.press(n < last - 1 ? 'Next sighting' : 'Continue');
      }
    } else await page.press(index < 6 ? 'Continue' : 'Finish lesson');
  }
  await page.shows('Lesson finished');
  expect(refreshed).toBe(3);
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

test.each(['same-size-pieces', 'what-is-left', 'look-at-gaps', 'jump-or-percent', 'beside-its-word', 'who-is-she', 'sentence-proves', 'real-subject', 'point-to-proof'] as const)('%s is finished by clicks, and a refresh returns to the first part of its puzzle', async (slug) => {
  const address = `/lessons/${slug}`;
  const steps = contents[slug];
  const page = await open(address);
  const refresh = async () => {
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
  };
  const says = (text: string) => vi.waitFor(() => expect(page.element.textContent).toContain(text));
  let refreshed = 0;
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'practice') {
      await page.shows('Question 1 of 3');
      const { id, skill, count } = starts().at(-1)!;
      expect([skill, count]).toEqual([step.skill, step.count]);
      server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
      await refresh();
      await page.shows('You got 2 of 3');
      expect(starts().map((s) => s.id)).toEqual([id, id]);
      await page.press('Continue');
      continue;
    }
    await page.shows(`Step ${index + 1} of ${steps.length}`);
    if (step.kind === 'bars' || step.kind === 'gaps' || step.kind === 'order' || step.kind === 'highlight') {
      const asks = step.kind === 'gaps' ? asksOf(step) : step.asks;
      const last = asks.length;
      const answer = async (n: number) => {
        await says(`Part ${n + 1} of ${last}`);
        const right = asks[n]!.choices.find(({ right }) => right)!;
        await page.press('at' in right ? (step as HighlightStep).text[right.at]! : right.text);
        await page.press(n < last - 1 ? 'Next part' : 'Continue');
      };
      await answer(0);
      await says(`Part 2 of ${last}`);
      await refresh();
      await page.shows(`Step ${index + 1} of ${steps.length}`);
      refreshed++;
      for (const n of asks.keys()) await answer(n);
    } else await page.press(index < steps.length - 1 ? 'Continue' : 'Finish lesson');
  }
  await page.shows('Lesson finished');
  expect(refreshed).toBe(3);
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

test('"Find the link before the word" is finished by clicks, and a refresh returns to the first item of its puzzle', async () => {
  const address = '/lessons/link-first';
  const steps = contents['link-first'];
  const page = await open(address);
  const refresh = async () => {
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
  };
  const says = (text: string) => vi.waitFor(() => expect(page.element.textContent).toContain(text));
  let refreshed = 0;
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'practice') {
      await page.shows('Question 1 of 3');
      const { id, skill, count } = starts().at(-1)!;
      expect([skill, count]).toEqual(['completion-transition', 3]);
      server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
      await refresh();
      await page.shows('You got 2 of 3');
      expect(starts().map((s) => s.id)).toEqual([id, id]);
      await page.press('Continue');
      continue;
    }
    await page.shows(`Step ${index + 1} of 7`);
    if (step.kind === 'sorter') {
      const { item, items, buckets } = step;
      const sort = async (n: number) => {
        await says(`${item} ${n + 1} of ${items.length}`);
        await page.press(buckets[items[n]!.bucket]!);
        await page.press(n < items.length - 1 ? `Next ${item!.toLowerCase()}` : 'Continue');
      };
      await sort(0);
      await says(`${item} 2 of ${items.length}`);
      await refresh();
      await page.shows(`Step ${index + 1} of 7`);
      refreshed++;
      for (const n of items.keys()) await sort(n);
    } else await page.press(index < 6 ? 'Continue' : 'Finish lesson');
  }
  await page.shows('Lesson finished');
  expect(refreshed).toBe(3);
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

/** For each part of a puzzle its name, the buttons of the right answer and the one to the next part. Empty for a rule or a recap. */
function partsOf(step: Step): { name: string; taps: string[]; next: string }[] {
  if (step.kind === 'sorter') {
    const { item = 'Conclusion', items, buckets } = step;
    return items.map(({ bucket }) => ({ name: item, taps: [buckets[bucket]!], next: `Next ${item.toLowerCase()}` }));
  }
  if (step.kind === 'argument')
    return step.ideas.map(({ falls }) => ({ name: 'Idea', taps: ['Make it false', falls ? 'No, it falls' : 'Yes, it stands'], next: 'Next idea' }));
  if (step.kind !== 'scenario' && step.kind !== 'order' && step.kind !== 'highlight') return [];
  return step.asks.map(({ choices }) => {
    const right = choices.find(({ right }) => right)!;
    return { name: 'Part', taps: ['at' in right ? (step as HighlightStep).text[right.at]! : right.text], next: 'Next part' };
  });
}

test.each(['martial-law', 'gift-or-favor', 'every-person', 'what-next', 'test-the-part', 'praise-or-insult', 'sure-place', 'what-else'] as const)('%s is finished by clicks, a refresh returns to the same step, and it ends with its sources, if it has any', async (slug) => {
  const address = `/lessons/${slug}`;
  const steps = contents[slug];
  const page = await open(address);
  const refresh = async () => {
    await page.harness.navigateByUrl('/lessons');
    await page.harness.navigateByUrl(address);
  };
  const says = (text: string) => vi.waitFor(() => expect(page.element.textContent).toContain(text));
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'practice') {
      await page.shows('Question 1 of 3');
      const { id, skill, count } = starts().at(-1)!;
      expect([skill, count]).toEqual([step.skill, step.count]);
      server.sessions.set(id, { ...quiz(id), finishedAt: '2027-01-05T00:00:00.000Z' });
      await refresh();
      await page.shows('You got 2 of 3');
      expect(starts().at(-1)!.id).toBe(id);
      await page.press('Continue');
      continue;
    }
    const title = `Step ${index + 1} of ${steps.length}`;
    await page.shows(title);
    const parts = partsOf(step);
    if (parts.length > 0) {
      const answer = async (n: number) => {
        const { name, taps, next } = parts[n]!;
        await says(`${name} ${n + 1} of ${parts.length}`);
        for (const tap of taps) await page.press(tap);
        await page.press(n < parts.length - 1 ? next : 'Continue');
      };
      await answer(0);
      await says(`${parts[1]!.name} 2 of ${parts.length}`);
      await refresh();
      await page.shows(title);
      for (const n of parts.keys()) await answer(n);
    } else if (step.kind === 'recap') {
      const links = [...page.element.querySelectorAll<HTMLAnchorElement>('app-recap a')];
      expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.target, a.rel])).toEqual(
        (step.sources ?? []).map(({ title, url }) => [title, url, '_blank', 'noopener']),
      );
      expect(links.map((a) => a.parentElement!.textContent.trim())).toEqual((step.sources ?? []).map(({ title, locator }) => `Source: ${title}, ${locator}`));
      await page.press('Finish lesson');
    } else await page.press('Continue');
  }
  await page.shows('Lesson finished');
  const practices = steps.filter(({ kind }) => kind === 'practice');
  expect(new Set(starts().map(({ id }) => id)).size).toBe(practices.length); // each practice has its own questions
  expect(saves().at(-1)).toEqual({ step: 0, completed: true });
  expect(moments.filter((kind) => kind === 'lessonDone')).toHaveLength(1);
});

test('a lesson without sources ends with its text alone', async () => {
  const page = await openAt(6);
  await page.shows('Step 7 of 7');
  expect(page.element.querySelector('app-recap')!.textContent).not.toContain('Source');
  expect(page.element.querySelectorAll('app-recap :is(a, .soft)')).toHaveLength(0);
});

test('with too few questions for its first practice, "Which way does it run?" still has its second', async () => {
  const { topics } = replies;
  replies.topics = async () => {
    const body = await ((await topics()) as Response).json();
    body.topics[1].skills.find((s: { id: string }) => s.id === 'analogy-cause').live = 1;
    return Response.json(body);
  };
  server.place = { slug: 'which-way', step: 2, completed: false };
  const page = await open('/lessons/which-way');
  await page.shows('Step 4 of 8');
  expect(starts()).toEqual([]);
  await page.harness.navigateByUrl('/lessons');
  server.place = { slug: 'which-way', step: 5, completed: false };
  await page.harness.navigateByUrl('/lessons/which-way');
  await page.shows('Question 1 of 3');
  expect(starts().map(({ skill }) => skill)).toEqual(['analogy-degree']);
});

describe('the list', () => {
  test('puts the focus on its heading, also while her progress loads', async () => {
    replies.list = () => new Promise(() => {});
    const page = await open('/');
    await page.harness.navigateByUrl('/lessons');
    await page.shows('Lessons');
    await vi.waitFor(() => expect(document.activeElement).toBe(page.element.querySelector('h1')));
  });

  const lesson = (page: Awaited<ReturnType<typeof open>>) =>
    [...page.element.querySelectorAll(`a[href="${address}"] span:not(:has(span))`)].map((e) => e.textContent.trim()).filter(Boolean).join(', ');

  test('shows the links at once, then how far she is', async () => {
    let reply!: (response: Response) => void;
    replies.list = () => new Promise((resolve) => (reply = resolve));
    const page = await open('/lessons');
    expect(lesson(page)).toBe('Must it be true?, Identifying assumptions and drawing conclusions, 7 minutes');
    await vi.waitFor(() => expect(reply).toBeDefined());
    reply(Response.json({ lessons: [{ slug, step: 2, completed: false }] }));
    await vi.waitFor(() => expect(lesson(page)).toBe('Must it be true?, Identifying assumptions and drawing conclusions, 7 minutes, Step 3 of 7'));
  });

  test('shows the topic of each lesson', async () => {
    const page = await open('/lessons');
    const shown = [...page.element.querySelectorAll('li .soft')].map((e) => e.textContent.trim());
    expect(shown).toEqual(lessons.flatMap(({ topic, minutes }) => [topicNames[topic], `${minutes} minutes`]));
    expect(shown).toHaveLength(48);
    expect(shown.slice(6, 8)).toEqual(['Word analogy', '7 minutes']);
  });

  test('if that fails, the links stay and "Try again" loads it', async () => {
    replies.list = refused('unavailable', 503);
    const page = await open('/lessons');
    await vi.waitFor(() => expect(page.button('Try again')).toBeDefined(), 3000);
    expect(page.element.querySelector(`a[href="${address}"]`)).not.toBeNull();
    replies.list = () => Response.json({ lessons: [{ slug, step: 0, completed: true }] });
    await page.press('Try again');
    await vi.waitFor(() => expect(lesson(page)).toContain('✓ Done'));
    expect(page.button('Try again')).toBeUndefined();
  });
});
