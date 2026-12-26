// Today, the notebook and a mistake: only what needs a real browser. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MistakeCard, MistakeDetail } from '../shared/mistakes.js';
import type { PublicQuestion } from '../shared/question.js';
import { heading, options, pageFits, path, progress, settle } from './page-checks.js';

const card = (n: number, change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: `00000000-0000-4000-8000-00000000000${n}`, topic: { id: 'logic', name: 'Logical reasoning' },
  skill: { id: 'x', name: 'Assumptions that must be true' }, stem: 'Which one must be true?', state: 'learning', streak: 0,
  dueOn: '2027-01-09', due: false, timesMissed: 1, reason: null, note: null, notice: null, ...change,
});
const mistakes = [
  ...[0, 1, 2, 3].map((streak) => card(streak, { streak })),
  card(4, { state: 'mastered', streak: 4, dueOn: null }),
  card(5, { state: 'retired', streak: 2, dueOn: null, notice: 'withdrawn' }),
];
const detail: MistakeDetail = {
  ...mistakes[2]!, canRetry: true,
  question: {
    id: mistakes[2]!.questionId, version: 1, topic: 'logic', skill: 'x', stem: 'What follows from this?',
    stimulus: { kind: 'passage', data: { title: 'The late permits', paragraphs: ['The first says who filed.', 'The second says when.'] } },
    options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
  },
  explanation: {
    correct: false, chosen: 1, answer: 2, solution: 'Read each line once more.', trap: null, source: null,
    rationales: { 1: 'One is likely.', 2: 'Two is proven.', 3: 'Three is not said.', 4: 'Four is too strong.' },
  },
};

const me = { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 160, streak: { days: 5, longest: 12, rested: 1 } };

/** Answers everything, but `/api/today`, with `more` in it, only when the returned function is called. */
async function stub(page: Page, more: object = {}): Promise<() => void> {
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  const replies: [string, unknown][] = [
    ['/api/auth/get-session', { token: 't' }],
    ['/api/me', me],
    ['/api/mistakes', { due: 5, topics: [{ ...detail.topic, skills: [detail.skill] }], mistakes }],
    ['/api/mistakes/*', detail],
    ['/api/chest', { ready: false, last: null }],
    ['/api/progress', progress],
    ['/api/mocks', { now: '2027-01-05T02:00:00.000Z', open: null, last: { id: 'm-1', correct: 31, total: 50 }, older: [{ id: 'm-0', correct: 88, total: 150, endedOn: '2027-01-03' }], full: true }],
    ['/api/path', path],
  ];
  for (const [path, json] of replies) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.route('**/api/today', async (route) => {
    await arrived;
    await route.fulfill({ json: { open: { id: crypto.randomUUID(), answered: 3, total: 10 }, due: 5, plan: { size: 20, left: 20, lessonDone: true }, ...more } });
  });
  return arrive;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/**
 * The text of each control with its place on the page: x, y, width, height. That is its place in the layout, also while a
 * button that was tapped is still moving back.
 */
const layoutOf = (controls: Locator) =>
  controls.evaluateAll((all) => all.map((e) => {
      const control = e as HTMLElement;
      let [x, y] = [0, 0];
      for (let at: HTMLElement | null = control; at; at = at.offsetParent as HTMLElement | null) [x, y] = [x + at.offsetLeft, y + at.offsetTop];
      return [e.textContent!.trim(), [x, y, control.offsetWidth, control.offsetHeight].join(' ')];
    }));
/** Every control of Today that is there before the reply, or the text that takes the place of the main button. */
const placesOf = (page: Page) =>
  layoutOf(page.locator('app-start-plan .part > *, .halves:not(.more) :is(app-start-practice button, a)'));

for (const [width, height] of [[375, 667], [1366, 768]] as const)
  test(`the main button starts once by a tap before the plan arrives, and stays where it is, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const plan = { size: 20, left: 20, lessonDone: true };
    const arrive = await stub(page, { diagnostic: null, plan });
    const sent: { id: string; kind: string; count: number }[] = [];
    let open!: () => void;
    const opened = new Promise<void>((resolve) => (open = resolve));
    const quiz = { kind: 'review', finishedAt: null, questions: [detail.question!], feedback: {} };
    await page.route(/\/api\/sessions/, async (route) => {
      if (route.request().method() === 'POST') {
        sent.push(route.request().postDataJSON());
        await opened;
      }
      await route.fulfill({ json: { ...quiz, id: sent[0]!.id } });
    });
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Your level' })).toBeVisible();
    const main = button(page, "Start today's plan");
    await expect(main).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Mixed practice')).toBeInViewport({ ratio: 1 });
    const before = await placesOf(page);
    expect(before.length).toBeGreaterThan(10);
    const { x, y, width: wide, height: high } = (await main.boundingBox())!;
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + wide / 2, y + high / 2);
    await expect(button(page, 'Opening…')).toBeVisible();
    expect(sent).toEqual([]);
    arrive();
    await expect(page.getByRole('link', { name: 'Continue your practice (3 of 10 answered)' })).toBeVisible();
    await expect.poll(() => sent).toEqual([{ id: expect.any(String), kind: 'review', count: 5 }]);
    expect((await placesOf(page)).map(([, place]) => place)).toEqual(before.map(([, place]) => place));
    open();
    await expect(heading(page)).toHaveText('Question 1 of 1');
    expect(sent).toHaveLength(1);
  });

for (const [width, height, size] of [[375, 667, 100], [360, 640, 100], [375, 667, 200], [360, 640, 200], [1366, 768, 100]] as const)
  test(`no control of Today moves for any text or failure, at ${width}px with text at ${size}%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page); // its reply never comes
    const open = async () => {
      await page.goto('/');
      await expect(page.getByRole('region', { name: 'Your level' })).toBeVisible();
      if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
    };
    await open();
    const before = await placesOf(page);
    const stays = async (name: string) => {
      expect((await placesOf(page)).map(([, place]) => place), name).toEqual(before.map(([, place]) => place));
      expect(await pageFits(page), name).toBe(true);
    };
    const answers = async (json: object, status = 200) => {
      await page.unroute('**/api/today');
      await page.route('**/api/today', (route) => route.fulfill({ status, json }));
    };
    const show = async (name: string, json: object, status = 200) => {
      await answers(json, status);
      await open();
      await expect(page.getByText(name)).toBeVisible();
      await stays(name);
    };
    const nothing = { open: null, due: 0, diagnostic: null, plan: { size: 20, left: 20, lessonDone: true } };
    const failed = { error: 'unavailable', requestId: crypto.randomUUID() };
    for (const change of [
      { xp: 30_000 }, { streak: { days: 0, longest: 0, rested: 0 } }, { streak: { days: 5, longest: 5, rested: 0 } },
      { xp: 1_300, streak: { days: 120, longest: 134, rested: 2 } },
    ]) {
      await page.route('**/api/me', (route) => route.fulfill({ json: { ...me, ...change } }));
      await open();
      await stays(JSON.stringify(change));
    }
    await page.route('**/api/me', (route) => route.fulfill({ json: me }));
    await show('Your plan could not load', failed, 503);
    await show('The starting test has 40 questions', nothing);
    const mock = { id: 'm-1', answered: 4, total: 50, deadline: '2027-01-05T03:03:00.000Z' };
    await page.route('**/api/mocks', (route) => route.fulfill({ json: { now: '2027-01-05T02:00:00.000Z', open: mock, last: null, older: [], full: true } }));
    await show('Continue mock', nothing);
    await show('Continue the starting test (12 of 40 answered)', { ...nothing, diagnostic: { id: 'd-1', answered: 12, total: 40, finished: false } });
    await show('Done for today', { ...nothing, due: 5, plan: { ...nothing.plan, left: 0 } });
    // What opens the chest, with the longest line of the plan, and a treat that waits.
    const chestIs = (json: object) => page.route('**/api/chest', (route) => route.fulfill({ json: { ready: false, last: null, ...json } }));
    await chestIs({ need: { kind: 'mixed', left: 9 } });
    await show('answer 9 more mixed questions', nothing);
    await chestIs({ need: { kind: 'reviews', left: 128 } });
    await show('do your 128 due reviews', { ...nothing, due: 128, plan: { ...nothing.plan, left: 0 } });
    await chestIs({ treat: crypto.randomUUID() });
    await show('Open your treat', nothing);
    await chestIs({});
    await show('The other 28 can wait until tomorrow.', { ...nothing, open: { id: 'p-1', answered: 3, total: 10 }, due: 40, plan: { ...nothing.plan, left: 12 } });

    // A start that fails, held until the page is measured while the button is busy.
    let refuse!: () => void;
    await page.route('**/api/sessions', async (route) => {
      await new Promise<void>((resolve) => (refuse = resolve));
      await route.fulfill({ status: 503, json: failed });
    });
    for (const name of ['Start 12 reviews', 'Mixed practice']) {
      const asked = page.waitForRequest('**/api/sessions');
      await button(page, name).tap();
      await asked;
      await expect(button(page, 'Opening…')).toBeVisible();
      await stays(`${name}, opening`);
      refuse();
      await expect(button(page, name)).toBeVisible();
      await expect(page.getByRole('alert')).toContainText('Something went wrong');
      await stays(`${name}, failed`);
    }

    // A later load that fails, while she looks at the end of the page.
    await answers(failed, 503);
    const goOn = page.getByRole('link', { name: 'Continue your practice (3 of 10 answered)' });
    await goOn.scrollIntoViewIfNeeded();
    await settle(page);
    const place = await goOn.boundingBox();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(button(page, "Start today's plan")).toBeAttached();
    expect(await goOn.boundingBox()).toEqual(place);
    await stays('a later load that failed');
    expect(await goOn.boundingBox()).toEqual(place);
  });

for (const [width, height, size] of [[375, 667, 100], [360, 640, 100], [375, 667, 200], [360, 640, 200], [1366, 768, 100]] as const)
  test(`no setting moves while a choice is saved, fails or works, at ${width}px with text at ${size}%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    let status = 400;
    let answer!: () => void;
    await page.route('**/api/me', async (route) => {
      if (route.request().method() !== 'PATCH') return route.fulfill({ json: me });
      await new Promise<void>((resolve) => (answer = resolve));
      await route.fulfill(status === 204 ? { status } : { status, json: { error: 'invalid', requestId: crypto.randomUUID() } });
    });
    await page.goto('/settings');
    await expect(heading(page)).toBeFocused();
    if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
    const places = () => layoutOf(page.locator('main :is(a, button, label)'));
    const minutes = page.getByRole('group', { name: 'Minutes a day' }).getByRole('radio');
    await expect(minutes.nth(1)).toBeChecked();
    const before = await places();
    expect(before).toHaveLength(9);
    const stays = async (name: string) => {
      expect(await places(), name).toEqual(before);
      expect(await pageFits(page), name).toBe(true);
    };
    const choose = async () => {
      const asked = page.waitForRequest((request) => request.method() === 'PATCH');
      await page.getByText('45', { exact: true }).tap();
      await asked;
      await expect(minutes.nth(2)).toBeChecked();
      await stays('being saved');
      answer();
    };
    await choose();
    await expect(page.getByRole('alert')).toHaveText('Your choice was not saved. Try again in a minute.');
    await expect(page.getByText('send this code')).toBeVisible();
    await expect(minutes.nth(1)).toBeChecked();
    await stays('not saved');
    status = 204;
    await page.waitForTimeout(450); // a faster tap at the same place counts as a double tap
    await choose();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await stays('saved');
    // It is still there when she comes back.
    await page.getByRole('link', { name: 'Today' }).tap();
    await page.getByRole('link', { name: 'Settings' }).tap();
    await expect(minutes.nth(2)).toBeChecked();
  });

for (const [name, correct] of [['right', true], ['wrong', false]] as const)
  test(`no control of Today moves when a kept answer that is ${name} starts a new streak`, async ({ page }) => {
    (await stub(page))();
    let streak = { days: 0, longest: 6, rested: 0 };
    let save!: () => void;
    const held = new Promise<void>((resolve) => (save = resolve));
    await page.route('**/api/me', (route) => route.fulfill({ json: { ...me, streak, xp: streak.days && correct ? 170 : 160 } }));
    await page.route('**/api/sessions/*/answers', async (route) => {
      await held;
      streak = { days: 1, longest: 6, rested: 0 };
      await route.fulfill({ json: { ...detail.explanation, correct, xp: correct ? 10 : 0, card: null, review: null, reason: null } });
    });
    await page.addInitScript(() => localStorage.setItem('unsent:s-1', JSON.stringify({ id: 'a-1', questionId: 'q-1', chosen: 1, ms: 5 })));
    await page.goto('/');
    await expect(page.getByText('Welcome back. Longest: 6 days')).toBeVisible();
    await expect(button(page, 'Start 5 reviews')).toBeVisible();
    const before = await placesOf(page);
    save();
    await expect(page.getByText('Streak: 1 day')).toBeVisible();
    await expect(page.getByText('Longest: 6 days', { exact: true })).toBeVisible();
    expect(await placesOf(page)).toEqual(before);
  });

const chest = {
  day: '2027-01-05', kind: 'note', title: 'For after a long day', sticker: null,
  body: `${'You kept going today, and I saw it. '.repeat(20)}\n\n${'Uninterrupted'.repeat(5)}\n\nSee you tonight.`,
  recap: { lessons: ['Which way does “if” point?'], reviews: 12, mastered: 1 },
};
for (const [width, height, size] of [[375, 667, 100], [375, 667, 200], [360, 640, 200], [1366, 768, 100]] as const)
  test(`a double tap opens the chest once and moves no control, and a long note fits, at ${width}px with text at ${size}%`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    (await stub(page, { due: 0, plan: { size: 20, left: 0, lessonDone: true } }))();
    const sent: string[] = [];
    page.on('request', (request) => request.method() === 'POST' && sent.push(new URL(request.url()).pathname));
    let reply = { status: 503, json: { error: 'invalid', requestId: crypto.randomUUID() } as object };
    let answer!: () => void;
    let held = Promise.resolve();
    await page.route('**/api/chest', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { ready: true, last: null } });
      await held;
      await route.fulfill(reply);
    });
    await page.goto('/');
    const open = button(page, 'Open your chest');
    await expect(open).toBeVisible();
    if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
    const before = await placesOf(page);
    const stays = async (name: string) => {
      expect((await placesOf(page)).map(([, place]) => place), name).toEqual(before.map(([, place]) => place));
      expect(await pageFits(page), name).toBe(true);
    };

    await open.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Your chest could not open.');
    await stays('a chest that failed');
    expect(sent).toEqual(['/api/chest']);

    reply = { status: 200, json: { ready: false, last: chest } };
    held = new Promise((resolve) => (answer = resolve));
    await open.scrollIntoViewIfNeeded();
    await settle(page);
    const { x, y, width: wide, height: high } = (await open.boundingBox())!;
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + wide / 2, y + high / 2);
    await expect(button(page, 'Opening…')).toBeVisible();
    await stays('a chest that opens');
    answer();
    const title = page.getByRole('heading', { name: 'A note for you' });
    await expect(title).toBeFocused();
    await settle(page);
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('For after a long day')).toBeInViewport();
    await stays('an open chest');
    expect(sent).toEqual(['/api/chest', '/api/chest']);
    const cut = await page.locator('app-chest-content *').evaluateAll((all) =>
      all.filter((e) => e.scrollWidth > e.clientWidth + 1 && !(e instanceof SVGElement)).map((e) => e.className));
    expect(cut).toEqual([]);
  });

test('no control of Today moves when the chest button comes, alone or below the reviews, at any width and text size', async ({ page }) => {
  test.setTimeout(120_000);
  await stub(page);
  let chestIs: object;
  await page.route('**/api/chest', (route) =>
    route.fulfill(route.request().method() === 'GET' ? { json: { ready: false, last: null, ...chestIs } } : { status: 503, json: { error: 'invalid', requestId: 'r-1' } }));
  await page.route('**/api/treats/*', (route) => route.fulfill({ status: 503, json: { error: 'invalid', requestId: 'r-1' } }));
  for (const [width, height] of [[320, 568], [375, 667], [768, 1024], [844, 390], [1366, 768]] as const)
    for (const size of [100, 150, 200]) {
      await page.setViewportSize({ width, height });
      const at = `${width}px, ${size}%`;
      await page.unroute('**/api/today');
      let reply!: () => void;
      const held = new Promise<void>((resolve) => (reply = resolve));
      let due = 0;
      chestIs = { ready: true };
      await page.route('**/api/today', async (route) => {
        await held;
        await route.fulfill({ json: { open: null, due, plan: { size: 20, left: 0, lessonDone: true } } });
      });
      await page.goto('/');
      await expect(page.getByRole('region', { name: 'Your level' })).toBeVisible();
      if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
      const before = await placesOf(page);
      reply();
      const stays = async (name: string) => {
        expect.soft((await placesOf(page)).map(([, place]) => place), `${at}, ${name}`).toEqual(before.map(([, place]) => place));
        expect.soft(await pageFits(page), `${at}, ${name}`).toBe(true);
      };
      await expect(button(page, 'Open your chest')).toBeVisible();
      await stays('the chest');
      due = 128;
      chestIs = { treat: crypto.randomUUID(), need: { kind: 'reviews', left: 128 } };
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(button(page, 'Start reviews (128 due)')).toBeVisible();
      const treat = button(page, 'Open your treat');
      await expect(treat).toBeVisible();
      await expect(page.getByText('do your 128 due reviews')).toBeVisible();
      await stays('a treat below the reviews');
      await treat.click();
      await expect(page.getByRole('alert')).toContainText('Your treat could not open.');
      await stays('a treat that failed');
      // Nothing of the block lies on what stands below it.
      const [message, below] = [await page.getByRole('alert').boundingBox(), await button(page, 'Mixed practice').boundingBox()];
      expect.soft(message!.y + message!.height, at).toBeLessThanOrEqual(below!.y);
    }
});

test('the sign-in screen fits with very large text', async ({ page }) => {
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: { token: null } }));
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 667 });
    await page.goto('/');
    await expect(button(page, 'Sign in')).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    const outside = await page.locator('main *').evaluateAll((all) =>
      all.filter((e) => e.getBoundingClientRect().right > innerWidth || e.getBoundingClientRect().left < 0).map((e) => e.tagName));
    expect.soft(outside, `${width}px`).toEqual([]);
    expect.soft(await pageFits(page), `${width}px`).toBe(true);
  }
});

test('the second half of a double tap on the main button does not open the chest that has just come', async ({ page }) => {
  const arrive = await stub(page, { due: 0, plan: { size: 20, left: 0, lessonDone: true } });
  const sent: string[] = [];
  page.on('request', (request) => request.method() === 'POST' && sent.push(new URL(request.url()).pathname));
  await page.route('**/api/chest', (route) => route.fulfill({ json: route.request().method() === 'GET' ? { ready: true, last: null } : { ready: false, last: chest } }));
  await page.goto('/');
  const { x, y, width, height } = (await button(page, "Start today's plan").boundingBox())!;
  const tap = () => page.touchscreen.tap(x + width / 2, y + height / 2);
  await page.evaluate(() => {
    const times: number[] = [];
    Object.assign(window, { times });
    window.addEventListener('mousedown', (event) => times.push(event.timeStamp), { capture: true });
  });
  await tap();
  arrive();
  await page.waitForFunction(() => document.querySelector('app-chest-button button'), null, { polling: 'raf' });
  await tap();
  const [first, second] = await page.evaluate(() => (window as unknown as { times: number[] }).times);
  expect(second! - first!, 'or this test proves nothing').toBeLessThan(400);
  await page.waitForTimeout(500);
  await expect(button(page, 'Open your chest')).toBeVisible();
  expect(sent).toEqual([]);
  await tap();
  await expect(page.getByRole('heading', { name: 'A note for you' })).toBeFocused();
  expect(sent).toEqual(['/api/chest']);
});

for (const [width, height] of [[375, 667], [1366, 768]] as const)
  test(`the result of the starting test fits, and leads back to Today, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    (await stub(page))();
    const questions = Array.from({ length: 40 }, (_, i): PublicQuestion => ({ ...detail.question!, id: `q-${i}`, stimulus: null }));
    const feedback = Object.fromEntries(questions.map((q, i) =>
      [q.id, { ...detail.explanation!, correct: i % 3 > 0, xp: i % 3 > 0 ? 10 : 0, card: null, review: null, reason: null }]));
    const session = { id: 'd-1', kind: 'diagnostic', finishedAt: '2027-01-05T00:00:00.000Z', questions, feedback };
    const subtests = ['Verbal Ability', 'Analytical Ability', 'Numerical Ability', 'General Information']
      .map((name, i) => ({ id: `s-${i}`, name, answered: 10, correct: i < 2 ? 7 : 6 }));
    await page.route('**/api/sessions/d-1', (route) => route.fulfill({ json: session }));
    await page.route('**/api/sessions/d-1/finish', (route) => route.fulfill({ json: { answered: 40, correct: 26, subtests } }));
    await page.goto('/practice/d-1');
    await expect(heading(page)).toHaveText('You got 26 of 40');
    await expect(page.locator('.dots span')).toHaveCount(40);
    for (const line of ['Verbal Ability: 7 of 10', 'General Information: 6 of 10']) await expect(page.getByText(line)).toBeVisible();
    expect(await pageFits(page)).toBe(true);
    await page.getByRole('link', { name: 'Back to Today' }).tap();
    await expect(heading(page)).toHaveText('Today');
  });

test('nothing scrolls sideways at 375px with text at 200%, and no tile or card is cut', async ({ page }) => {
  (await stub(page))();
  for (const [address, last] of [
    ['/', page.getByRole('link', { name: /^Continue your practice/ })],
    ['/mistakes', page.getByRole('listitem').nth(5)],
    [`/mistakes/${detail.questionId}`, button(page, 'Retry')],
    ['/progress', page.locator('details').nth(1)],
    ['/mock', page.getByRole('link', { name: 'Your last mock: 31 of 50' })],
    ['/path', page.getByRole('listitem').nth(8)],
  ] as const) {
    await page.goto(address);
    await expect(last).toBeVisible();
    if (address === '/progress') await page.locator('summary').first().tap();
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    expect(await pageFits(page), address).toBe(true);
    const cut = await page.locator('main :is(a, button, summary)').evaluateAll((all) =>
      all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!.trim()));
    expect(cut, address).toEqual([]);
  }
});

for (const [width, height] of [[375, 667], [844, 390]] as const)
  test(`a start that fails in a topic of Progress moves nothing, and the next tap opens the practice, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    const sent: { id: string }[] = [];
    await page.route(/\/api\/sessions/, async (route) => {
      if (route.request().method() === 'POST') sent.push(route.request().postDataJSON());
      if (sent.length === 1) return route.fulfill({ status: 503, json: { error: 'unavailable', requestId: crypto.randomUUID() } });
      await route.fulfill({ json: { id: sent[1]!.id, kind: 'practice', finishedAt: null, questions: [detail.question!], feedback: {} } });
    });
    await page.goto('/progress');
    const topic = page.locator('details').first();
    await topic.locator('summary').tap();
    const start = topic.getByRole('button', { name: 'Practise this topic' });
    await expect(start).toBeVisible();
    await start.scrollIntoViewIfNeeded();
    await settle(page);
    await page.waitForTimeout(450); // a faster tap at the same place counts as a double tap
    const places = () => page.locator('main :is(a, button, summary)').evaluateAll((all) =>
      all.map((e) => [e.textContent!.trim(), (e as HTMLElement).offsetTop, e.clientWidth, e.clientHeight, window.scrollY]));
    const before = await places();
    expect(before.length).toBeGreaterThan(5);
    await start.tap();
    const message = topic.getByRole('alert');
    await expect(message).toContainText('Something went wrong');
    await expect(message).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('send this code')).toBeAttached();
    await expect(start).toHaveAttribute('aria-disabled', 'false');
    expect(await places()).toEqual(before);
    await start.tap();
    await expect(heading(page)).toHaveText('Question 1 of 1');
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ id: sent[0]!.id, kind: 'practice', topic: 'word-analogy', count: 10 });
  });

test('a boss that fails to start moves nothing, also where its message needs one line more than the text before it', async ({ page }) => {
  await stub(page);
  await page.route('**/api/sessions', (route) => route.fulfill({ status: 503, json: { error: 'unavailable', requestId: crypto.randomUUID() } }));
  for (const width of [363, 366, 369, 807, 814, 821]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/path');
    const meet = page.getByRole('button', { name: /^Meet the .* boss$/ });
    await expect(meet).toBeVisible();
    const before = await layoutOf(page.locator('main :is(a, button)'));
    await meet.click();
    await expect(page.getByRole('alert')).toContainText('Something went wrong');
    await expect(meet).toHaveAttribute('aria-disabled', 'false');
    expect(await layoutOf(page.locator('main :is(a, button)')), `${width}px`).toEqual(before);
  }
});

for (const [width, height] of [[375, 667], [844, 390]] as const)
  test(`a double tap meets a boss once, a start that fails moves nothing, and a hit moves no question, at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await stub(page);
    const sent: object[] = [];
    let answer!: () => void;
    let held = new Promise<void>((resolve) => (answer = resolve));
    const questions = [1, 2].map((n): PublicQuestion => ({ ...detail.question!, id: `q-${n}`, stimulus: null }));
    const boss = { id: 'b-9', kind: 'boss', finishedAt: null, questions, feedback: {} };
    await page.route(/\/api\/sessions/, async (route) => {
      if (route.request().url().endsWith('/answers'))
        return route.fulfill({ json: { ...detail.explanation, correct: true, chosen: 2, xp: 10, card: null, review: null, reason: null } });
      if (route.request().method() === 'POST') {
        sent.push(route.request().postDataJSON());
        await held;
        if (sent.length === 1) return route.fulfill({ status: 503, json: { error: 'unavailable', requestId: crypto.randomUUID() } });
      }
      await route.fulfill({ json: boss });
    });
    await page.goto('/path');
    const meet = page.getByRole('button', { name: /^Meet the .* boss$/ });
    await meet.scrollIntoViewIfNeeded();
    await settle(page);
    const places = async () => [await page.evaluate(() => window.scrollY), ...(await layoutOf(page.locator('main :is(a, button)')))];
    const before = await places();
    expect(before.length).toBeGreaterThan(8);
    const { x, y, width: wide, height: high } = (await meet.boundingBox())!;
    const doubleTap = async () => {
      for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + wide / 2, y + high / 2);
    };
    await doubleTap();
    await expect(button(page, 'Opening…')).toBeVisible();
    await settle(page);
    // Everything stays where it is while the boss opens. Only the label is another one.
    const withoutLabel = (all: Awaited<ReturnType<typeof places>>) => all.map((place) => (Array.isArray(place) ? place[1] : place));
    expect(withoutLabel(await places())).toEqual(withoutLabel(before));
    answer();
    await expect(page.getByRole('alert')).toContainText('Something went wrong');
    await expect(page.getByText('send this code')).toBeAttached();
    expect(sent).toHaveLength(1);
    await expect(meet).toHaveAttribute('aria-disabled', 'false');
    await settle(page);
    expect(await places()).toEqual(before);

    held = Promise.resolve();
    await page.waitForTimeout(450); // a faster tap at the same place counts as a double tap
    await doubleTap();
    await expect(heading(page)).toHaveText('Question 1 of 2');
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    const hits = page.locator('.hits');
    await expect(hits).toHaveText('Hits: 0');
    // In the layout, because on a low screen the page scrolls to the result.
    const spots = async () => (await layoutOf(page.locator('.hits, h1, .stem'))).map(([, place]) => place);
    const still = await spots();
    await page.waitForTimeout(450);
    await options(page).nth(1).tap();
    await expect(hits).toHaveText('Hits: 1');
    await settle(page);
    expect(still).toHaveLength(3);
    expect(await spots()).toEqual(still);
  });

/** The second one stands beside the first, not below it. */
async function sideBySide(left: Locator, right: Locator) {
  const [a, b] = [(await left.boundingBox())!, (await right.boundingBox())!];
  expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(1);
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
}

/** What Tab reaches, one after the other. Each one must show the focus. */
async function reached(page: Page, count: number) {
  const names: string[] = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press('Tab');
    const { name, outline } = await page.evaluate(() => {
      const e = document.activeElement!;
      return { name: (e.closest('label') ?? e).textContent!.replace(/\s+/g, ' ').trim(), outline: getComputedStyle(e).outlineStyle };
    });
    expect(outline, name).toBe('solid');
    names.push(name);
  }
  return names;
}

test('on a computer, the keyboard goes through each column from top to bottom', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  (await stub(page))();
  await page.goto('/');
  await expect(button(page, 'Start 5 reviews')).toBeVisible();
  await sideBySide(page.getByRole('region', { name: 'Time until the exam' }), page.getByRole('link', { name: 'Choose a topic' }));
  expect(await reached(page, 11)).toEqual([
    'Start 5 reviews', 'Mixed practice', 'Choose a topic', 'Mistake Notebook', 'Lessons', 'Path', 'Progress', 'Mock exam', 'My cards',
    'Settings', 'Continue your practice (3 of 10 answered)',
  ]);
  await page.goto('/settings');
  await expect(heading(page)).toBeFocused();
  expect(await reached(page, 4)).toEqual(['30', 'Automatic', 'Sounds and vibration On', 'Sign out']);
  await page.goto(`/mistakes/${detail.questionId}`);
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveCSS('outline-style', 'none'); // it is no control
  await sideBySide(page.getByText('Logical reasoning · Assumptions'), page.locator('app-explanation'));
  expect(await reached(page, 13)).toEqual([
    'Back to Mistake Notebook', 'Option 1✗ Your answer', 'Option 2✓ Correct answer', 'Option 3', 'Option 4',
    'Why the other options are wrong', "Didn't know how", 'Misread it', 'Rushed', 'Guessed', 'Your note', 'Save note', 'Retry',
  ]);
});
