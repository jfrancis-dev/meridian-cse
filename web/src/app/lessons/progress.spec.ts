import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { LessonPlace } from '../../../../shared/lesson-progress';
import { Api } from '../api';
import { Auth } from '../auth';
import { DayPlan } from '../day-plan';
import { Failure } from '../failure';
import { TODAY_ENTRY } from '../today-entries';
import { lessonEntry } from './entry';
import { LessonProgress } from './progress';

const slug = 'must-be-true';
const key = `lesson:her-id:${slug}`;
const at = (step: number, completed = false): LessonPlace => ({ step, completed });

/** Requests wait here until the test answers them. */
let sent: { place: LessonPlace; reply: (error?: Failure) => void }[];
let saved: { slug: string; step: number; completed: boolean }[];
let order: string[];
/** Who is signed in. */
let person: string | null;

function start(providers = lessonEntry) {
  [sent, saved, order] = [[], [], []];
  const api = {
    saveLesson: (_slug: string, place: LessonPlace) => {
      order.push(`put ${place.step}`);
      return new Promise<void>((resolve, reject) => {
        sent.push({ place, reply: (error) => (error ? reject(error) : resolve()) });
      });
    },
    lessons: async () => {
      order.push('get');
      return { lessons: saved };
    },
  };
  TestBed.configureTestingModule({ providers: [...providers, { provide: Api, useValue: api }, { provide: Auth, useValue: { person: () => person } }] });
  return TestBed.inject(LessonProgress);
}
const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  localStorage.clear();
  person = 'her-id';
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

test('sends one place at a time, and of those that wait only the newest', async () => {
  const progress = start();
  const saves = [progress.save(slug, at(1))];
  await settle();
  saves.push(...[2, 3, 4].map((step) => progress.save(slug, at(step))));
  await settle();
  expect(sent.map((s) => s.place)).toEqual([at(1)]);
  sent[0]!.reply();
  await settle();
  expect(sent.map((s) => s.place)).toEqual([at(1), at(4)]);
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(at(4)); // the first reply removed only its own
  sent[1]!.reply();
  await Promise.all(saves);
  expect(localStorage).toHaveLength(0);
});

test('a place is kept before it is sent, and after a failure, which does not stop the next one', async () => {
  const progress = start();
  const first = progress.save(slug, at(1));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(at(1));
  await settle();
  sent[0]!.reply(new Failure('unavailable'));
  await expect(first).rejects.toMatchObject({ code: 'unavailable' });
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual(at(1));
  const second = progress.save(slug, at(2));
  await settle();
  sent[1]!.reply();
  await second;
  expect(localStorage).toHaveLength(0);
});

test('loading first sends what was kept, and fails if that fails', async () => {
  localStorage.setItem(key, JSON.stringify(at(0, true)));
  const progress = start();
  const failed = progress.load();
  await settle();
  sent[0]!.reply(new Failure('unavailable'));
  await expect(failed).rejects.toMatchObject({ code: 'unavailable' });
  expect(order).toEqual(['put 0']);

  saved = [{ slug, ...at(0, true) }];
  const loaded = progress.load();
  await settle();
  sent[1]!.reply();
  expect(await loaded).toEqual(saved);
  expect(order).toEqual(['put 0', 'put 0', 'get']);
  expect(localStorage).toHaveLength(0);
});

test.each(['{"step":', 'null', '5', '{"step":"1","completed":false}', '{"step":100,"completed":false}', '{"step":1}'])(
  'loading ignores something else in that place: %s',
  async (text) => {
    localStorage.setItem(key, text);
    expect(await start().load()).toEqual([]);
    expect(order).toEqual(['get']);
  },
);

test('a place that was not saved is never sent for another person, and waits for her', async () => {
  const progress = start();
  const failed = progress.save(slug, at(3));
  await settle();
  sent[0]!.reply(new Failure('unavailable'));
  await expect(failed).rejects.toMatchObject({ code: 'unavailable' });

  for (const other of ['other-id', null]) {
    person = other;
    order.length = 0;
    await progress.load();
    expect(order).toEqual(['get']);
  }
  person = 'her-id';
  const loaded = progress.load();
  await settle();
  expect(sent.at(-1)!.place).toEqual(at(3));
  sent.at(-1)!.reply();
  await loaded;
  expect(localStorage).toHaveLength(0);
});

test('while it is not known who is signed in, a place is sent and not kept', async () => {
  person = null;
  const save = start().save(slug, at(1));
  expect(localStorage).toHaveLength(0);
  await settle();
  sent[0]!.reply();
  await save;
});

test('it works when the browser refuses its storage', async () => {
  for (const method of ['getItem', 'setItem', 'removeItem'] as const)
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('refused', 'SecurityError');
    });
  const progress = start();
  const save = progress.save(slug, at(1));
  await settle();
  sent[0]!.reply();
  await save;
  expect(await progress.load()).toEqual([]);
});

test('its link on Today is a tile', async () => {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  start();
  const fixture = TestBed.createComponent(TestBed.inject(TODAY_ENTRY)[0]!.component!);
  await fixture.whenStable();
  const links = [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')];
  expect(links.map((a) => [a.textContent, a.className, a.getAttribute('href')])).toEqual([['Lessons', 'tile', '/lessons']]);
});

test('the daily plan gets the first lesson that is not completed, or nothing after the last', async () => {
  start();
  const { next } = TestBed.inject(TODAY_ENTRY)[0]!;
  const first = { label: 'Lesson: Must it be true?', link: '/lessons/must-be-true', minutes: 7, started: false };
  expect(await next!()).toEqual(first);
  saved = [{ slug, ...at(3) }];
  expect(await next!()).toEqual({ ...first, started: true });
  saved = [{ slug, ...at(3, true) }];
  expect(await next!()).toEqual({ label: 'Lesson: Take it away and see', link: '/lessons/take-it-away', minutes: 7, started: false });
  saved.push({ slug: 'take-it-away', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Make the sentence exact', link: '/lessons/exact-sentence', minutes: 7, started: false });
  saved.push({ slug: 'exact-sentence', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Which way does it run?', link: '/lessons/which-way', minutes: 8, started: false });
  saved.push({ slug: 'which-way', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Draw it before you trust it', link: '/lessons/draw-it', minutes: 8, started: false });
  saved.push({ slug: 'draw-it', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Which way does “if” point?', link: '/lessons/if-then', minutes: 8, started: false });
  saved.push({ slug: 'if-then', ...at(0, true) });
  expect(await next!()).toBeNull();
});

describe('the end of a lesson that is still kept when Today opens', () => {
  /** Opens the plan. The server counts the lesson once its end is saved. */
  function openPlan(due: number) {
    localStorage.setItem(key, JSON.stringify(at(6, true)));
    start();
    const today = vi.fn(async () => {
      const lessonDone = saved.length > 0;
      return { open: null, due, diagnostic: undefined, plan: { size: 20, left: lessonDone ? 15 : 20, lessonDone } };
    });
    Object.assign(TestBed.inject(Api), { today });
    const plan = TestBed.inject(DayPlan);
    plan.open();
    return { plan, today };
  }
  const arrives = () => {
    saved = [{ slug, ...at(6, true) }];
    sent.at(-1)!.reply();
  };

  test.each([
    ['with a lesson next', 0, null, { kind: 'practice', count: 15 }],
    ['with reviews due', 3, { kind: 'reviews', count: 3 }, { kind: 'reviews', count: 3 }],
  ])('goes out, and is the one lesson of the day, %s', async (_name, due, first, then) => {
    const { plan, today } = openPlan(due);
    await settle();
    expect(sent.map((s) => s.place)).toEqual([at(6, true)]);
    expect(plan.step()).toEqual(first); // reviews needn't wait for it
    arrives();
    await vi.waitFor(() => expect(plan.reply()?.plan).toEqual({ size: 20, left: 15, lessonDone: true }));
    expect(plan.step()).toEqual(then);
    expect(plan.saved()).toBe(1); // so the level card asks again
    expect(localStorage).toHaveLength(0);
    await settle();
    expect([sent.length, today.mock.calls.length]).toEqual([1, 2]);
  });

  test('stays kept offline, offers no second lesson, and goes out with the next load', async () => {
    const { plan } = openPlan(0);
    await settle();
    sent[0]!.reply(new Failure('unavailable', null, true));
    await vi.waitFor(() => expect(plan.step()).toEqual({ kind: 'practice', count: 20 }));
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(at(6, true));
    expect([sent.length, plan.saved()]).toEqual([1, 0]);
    void plan.load();
    await settle();
    expect(sent).toHaveLength(2);
    arrives();
    await vi.waitFor(() => expect(plan.step()).toEqual({ kind: 'practice', count: 15 }));
    expect(localStorage).toHaveLength(0);
  });
});
