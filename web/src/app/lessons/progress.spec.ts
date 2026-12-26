import { effect } from '@angular/core';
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
/** The list of lessons never comes. */
let hangs: boolean;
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
      if (hangs) await new Promise(() => {});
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
  hangs = false;
});
afterEach(() => {
  vi.useRealTimers();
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

test('what is still kept goes out as it is after the wait, not as it was before', async () => {
  const progress = start();
  progress.save(slug, at(3)).catch(() => {});
  await settle();
  const sending = progress.sendUnsent();
  await settle();
  const newer = progress.save(slug, at(4));
  sent[0]!.reply();
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  sent[1]!.reply();
  await newer;
  await settle();
  expect(sent.map((s) => s.place)).toEqual([at(3), at(4)]);
  expect(await sending).toBe(true);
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
  expect(await next!()).toEqual({ label: 'Lesson: What else could explain it?', link: '/lessons/what-else', minutes: 8, started: false });
  saved.push({ slug: 'what-else', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Make the sentence exact', link: '/lessons/exact-sentence', minutes: 7, started: false });
  saved.push({ slug: 'exact-sentence', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Which way does it run?', link: '/lessons/which-way', minutes: 8, started: false });
  saved.push({ slug: 'which-way', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Draw it before you trust it', link: '/lessons/draw-it', minutes: 8, started: false });
  saved.push({ slug: 'draw-it', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Which way does “if” point?', link: '/lessons/if-then', minutes: 8, started: false });
  saved.push({ slug: 'if-then', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Start with the sure place', link: '/lessons/sure-place', minutes: 8, started: false });
  saved.push({ slug: 'sure-place', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Let the sentence prove it', link: '/lessons/sentence-proves', minutes: 7, started: false });
  saved.push({ slug: 'sentence-proves', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Test the word part', link: '/lessons/test-the-part', minutes: 8, started: false });
  saved.push({ slug: 'test-the-part', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Praise, plain or insult?', link: '/lessons/praise-or-insult', minutes: 8, started: false });
  saved.push({ slug: 'praise-or-insult', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Same-size pieces first', link: '/lessons/same-size-pieces', minutes: 8, started: false });
  saved.push({ slug: 'same-size-pieces', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Percent of what is left', link: '/lessons/what-is-left', minutes: 8, started: false });
  saved.push({ slug: 'what-is-left', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Look at the gaps', link: '/lessons/look-at-gaps', minutes: 7, started: false });
  saved.push({ slug: 'look-at-gaps', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Big jump or big percent?', link: '/lessons/jump-or-percent', minutes: 8, started: false });
  saved.push({ slug: 'jump-or-percent', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Find the link before the word', link: '/lessons/link-first', minutes: 7, started: false });
  saved.push({ slug: 'link-first', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Put it beside its word', link: '/lessons/beside-its-word', minutes: 7, started: false });
  saved.push({ slug: 'beside-its-word', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Who is “she”?', link: '/lessons/who-is-she', minutes: 8, started: false });
  saved.push({ slug: 'who-is-she', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Find the real subject', link: '/lessons/real-subject', minutes: 7, started: false });
  saved.push({ slug: 'real-subject', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Point to the proof', link: '/lessons/point-to-proof', minutes: 8, started: false });
  saved.push({ slug: 'point-to-proof', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: What stops under martial law?', link: '/lessons/martial-law', minutes: 8, started: false });
  saved.push({ slug: 'martial-law', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: A gift by any other name', link: '/lessons/gift-or-favor', minutes: 8, started: false });
  saved.push({ slug: 'gift-or-favor', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: Every person, or only citizens?', link: '/lessons/every-person', minutes: 8, started: false });
  saved.push({ slug: 'every-person', ...at(0, true) });
  expect(await next!()).toEqual({ label: 'Lesson: What happens to it next?', link: '/lessons/what-next', minutes: 7, started: false });
  saved.push({ slug: 'what-next', ...at(0, true) });
  expect(await next!()).toBeNull();
});

test('the daily plan gets the first unfinished lesson, also when she has begun a later one, which keeps its place', async () => {
  start();
  const { next } = TestBed.inject(TODAY_ENTRY)[0]!;
  saved = [['must-be-true', 'take-it-away'].map((slug) => ({ slug, ...at(0, true) })), { slug: 'exact-sentence', ...at(3) }].flat();
  expect(await next!()).toEqual({ label: 'Lesson: What else could explain it?', link: '/lessons/what-else', minutes: 8, started: false });
  saved.push({ slug: 'what-else', ...at(0, true) });
  expect(await next!()).toMatchObject({ link: '/lessons/exact-sentence', started: true });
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

  /** Every step that the plan offers from now on. */
  const offered = (plan: DayPlan) => {
    const steps: string[] = [];
    TestBed.runInInjectionContext(() => effect(() => void steps.push(plan.step()?.kind ?? 'none')));
    return steps;
  };

  test.each<[string, (plan: DayPlan) => Promise<unknown>]>([
    ['the lesson itself', async () => {
      TestBed.inject(LessonProgress).save(slug, at(6, true)).catch(() => {}); // her last "Continue"
    }],
    ['an earlier Today', async (plan) => {
      plan.open();
      await settle();
      plan.close();
    }],
  ])('counts once if %s is sending it, and Today opens meanwhile', async (_name, before) => {
    const { plan, today } = openPlan(0);
    plan.close();
    localStorage.clear();
    await settle();
    [sent.length, order.length] = [0, 0];
    today.mockClear();
    const steps = offered(plan);
    localStorage.setItem(key, JSON.stringify(at(6, true)));
    await before(plan);
    await settle();
    const asked = today.mock.calls.length;
    const told = plan.saved();
    plan.open();
    void plan.load(); // and the tab becomes visible again
    await settle();
    expect(sent.map((s) => s.place)).toEqual([at(6, true)]);
    arrives();
    await vi.waitFor(() => expect(plan.step()).toEqual({ kind: 'practice', count: 15 }));
    await settle();
    expect(plan.reply()!.plan.lessonDone).toBe(true);
    expect(plan.saved() - told).toBe(1); // the level card asks again, once
    expect(today.mock.calls.length - asked).toBe(3);
    expect([sent.length, steps.includes('lesson'), localStorage.length]).toEqual([1, false, 0]);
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

describe('the plan does not wait long for a lesson', () => {
  function openPlan(kept?: LessonPlace) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    if (kept) localStorage.setItem(key, JSON.stringify(kept));
    start();
    const today = async () => {
      const lessonDone = saved.some(({ completed }) => completed);
      return { open: null, due: 0, diagnostic: undefined, plan: { size: 20, left: lessonDone ? 15 : 20, lessonDone } };
    };
    Object.assign(TestBed.inject(Api), { today });
    const plan = TestBed.inject(DayPlan);
    plan.open();
    return plan;
  }

  test.each([['its end', at(6, true)], ['a place in it', at(3)]])('if %s is never answered: it is sent once and stays kept', async (_name, kept) => {
    const plan = openPlan(kept);
    await vi.advanceTimersByTimeAsync(7_000);
    expect(plan.step()).toBeNull();
    await vi.advanceTimersByTimeAsync(1_500);
    expect(plan.step()).toEqual({ kind: 'practice', count: 20 });
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(kept);
    expect(order).toEqual([`put ${kept.step}`]);
    // It arrives after all, and counts once.
    saved = [{ slug, ...kept }];
    sent[0]!.reply();
    await vi.waitFor(() => expect(plan.saved()).toBe(1));
    await vi.waitFor(() => expect(plan.step()).toMatchObject(kept.completed ? { kind: 'practice', count: 15 } : { kind: 'lesson' }));
    expect(order.filter((what) => what !== 'get')).toEqual([`put ${kept.step}`]);
    expect(localStorage).toHaveLength(0);
  });

  test('if the list of lessons never comes', async () => {
    hangs = true;
    const plan = openPlan();
    await vi.advanceTimersByTimeAsync(8_500);
    expect(plan.step()).toEqual({ kind: 'practice', count: 20 });
  });

  test('and a place that could not be saved is not sent again for it, but counts as hers', async () => {
    const plan = openPlan(at(3));
    await vi.advanceTimersByTimeAsync(10);
    sent[0]!.reply(new Failure('unavailable'));
    await vi.waitFor(() => expect(plan.step()).toMatchObject({ kind: 'lesson', link: '/lessons/must-be-true' }));
    expect(order).toEqual(['put 3', 'get']);
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual(at(3));
  });

  test('a second load does not send again what is on its way', async () => {
    const plan = openPlan(at(3));
    await vi.advanceTimersByTimeAsync(10);
    void plan.load();
    await vi.advanceTimersByTimeAsync(10);
    saved = [{ slug, ...at(3) }];
    sent[0]!.reply();
    await vi.waitFor(() => expect(plan.step()).toMatchObject({ kind: 'lesson' }));
    await vi.advanceTimersByTimeAsync(100);
    expect(sent).toHaveLength(1);
  });
});
