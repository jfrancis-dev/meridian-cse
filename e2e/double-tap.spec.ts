// Every reply is a stub, so this needs no sign-in.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Feedback } from '../shared/quiz.js';
import { heading, nextButton, options } from './page-checks.js';

test.beforeEach(async ({ page }) => {
  const replies = {
    '/api/auth/get-session': { token: 't' },
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
    '/api/today': { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } },
  };
  for (const [path, json] of Object.entries(replies)) await page.route(`**${path}`, (route) => route.fulfill({ json }));
});

const gaps = [60, 120, 200, 300];
// Question 2 is longer, so one of its options comes where "Next question" was.
const stems = ['Which one is right?', 'Which one is right? '.repeat(8).trim()];
const questions = stems.map((stem, index) => ({
  id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem, stimulus: null,
  options: [3, 1, 4, 2].map((position) => ({ position, body: `Option ${position}${' and more'.repeat(index * 12)}`, visual: null })),
}));

const right: Feedback = {
  correct: true, chosen: 3, answer: 3, solution: 'Short.', trap: null, source: null, xp: 0, card: null, review: null, reason: null,
  rationales: { 1: 'One.', 2: 'Two.', 3: 'Three.', 4: 'Four.' },
};
/** Opens a practice with `answered` questions done, and answers the next one. */
async function openStub(page: Page, answered: 0 | 1) {
  const id = crypto.randomUUID();
  const feedback = answered ? { [questions[0]!.id]: right } : {};
  await page.route('**/api/sessions/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/answers')) return route.fulfill({ json: right });
    if (pathname.endsWith('/finish')) return route.fulfill({ json: { answered: 2, correct: 2 } });
    return route.fulfill({ json: { id, kind: 'practice', finishedAt: null, questions, feedback } });
  });
  await page.goto(`/practice/${id}`);
  await expect(heading(page)).toHaveText(`Question ${answered + 1} of 2`);
  await options(page).first().tap();
}
/** Taps twice at the same place, then waits until a tap there counts again. Returns that place. */
async function doubleTap(page: Page, name: string, gap: number) {
  const target = page.getByRole('main').getByText(name, { exact: true });
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const place = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.waitForTimeout(500); // apart from the tap before
  const first = page.touchscreen.tap(...place);
  await page.waitForTimeout(gap);
  await Promise.all([first, page.touchscreen.tap(...place)]);
  await page.waitForTimeout(500);
  return place;
}
const controlAt = (page: Page, place: readonly [number, number]) =>
  page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button, a')?.textContent?.trim(), place);

test('double taps on "Next question" choose nothing in the new question', async ({ page }) => {
  for (const gap of gaps) {
    await openStub(page, 0);
    const place = await doubleTap(page, 'Next question', gap);
    await expect(heading(page)).toHaveText('Question 2 of 2');
    expect(await controlAt(page, place)).toMatch(/^Option/); // or this test proves nothing
    await expect(page.locator('[aria-pressed=true]'), `${gap} ms`).toHaveCount(0);
    await expect(heading(page), `${gap} ms`).toBeFocused();
    await page.touchscreen.tap(...place);
    await expect(page.locator('[aria-pressed=true]')).toHaveCount(1);
  }
});

/** The first load and its automatic retry fail. After that, the reply comes at once. */
async function failsFirst(page: Page, address: string, json: unknown) {
  let count = 0;
  await page.unroute(address);
  await page.route(address, (route) =>
    ++count <= 2
      ? route.fulfill({ status: 503, json: { error: 'unavailable', requestId: 'abc-123' } })
      : route.fulfill({ json }),
  );
}

test('double taps on "Try again" start no practice in the topic list', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && sent.push(r.url()));
  const topics = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
    id, name: `Topic ${id}`, subtest: { id: 's', name: 'Subtest' }, live: 100, attempts: 0, accuracy: null, skills: [],
  }));
  for (const gap of gaps) {
    await failsFirst(page, '**/api/topics', { topics });
    await page.goto('/practice');
    const place = await doubleTap(page, 'Try again', gap);
    expect(await controlAt(page, place)).toMatch(/^Topic/);
    expect(page.url(), `${gap} ms`).toMatch(/\/practice$/);
    expect(sent, `${gap} ms`).toEqual([]);
  }
});

test('double taps on a topic where the link "Today" comes do not leave the practice', async ({ page }) => {
  const topics = [...'abcdefghijklmnop'].map((id) => ({
    id, name: `Topic ${id}`, subtest: { id: 's', name: 'Subtest' }, live: 100, attempts: 0, accuracy: null, skills: [],
  }));
  const quiz = { id: crypto.randomUUID(), kind: 'practice', finishedAt: null, questions, feedback: {} };
  await page.route('**/api/topics', (route) => route.fulfill({ json: { topics } }));
  await page.route(/\/api\/sessions/, (route) => route.fulfill({ json: quiz }));
  for (const gap of gaps) {
    await page.goto('/practice');
    const topic = page.getByRole('button', { name: 'Topic d' });
    await topic.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 2));
    const place = [60, 24] as const;
    expect(await controlAt(page, place)).toMatch(/^Topic d/);
    await page.waitForTimeout(500);
    const first = page.touchscreen.tap(...place);
    await page.waitForTimeout(gap);
    await Promise.all([first, page.touchscreen.tap(...place)]);
    await expect(heading(page)).toHaveText('Question 1 of 2');
    await page.waitForTimeout(500);
    expect(await controlAt(page, place), 'or this test proves nothing').toBe('← Today');
    await expect(heading(page), `${gap} ms`).toHaveText('Question 1 of 2');
  }
});

test('double taps on "Try again" choose nothing in the player', async ({ page }) => {
  const id = crypto.randomUUID();
  const question = { ...questions[0]!, stem: 'Which one is right? '.repeat(5).trim() };
  for (const gap of gaps) {
    await failsFirst(page, '**/api/sessions/*', { id, kind: 'practice', finishedAt: null, questions: [question], feedback: {} });
    await page.goto(`/practice/${id}`);
    const place = await doubleTap(page, 'Try again', gap);
    expect(await controlAt(page, place)).toMatch(/^Option/);
    await expect(page.locator('[aria-pressed=true]'), `${gap} ms`).toHaveCount(0);
    await expect(heading(page), `${gap} ms`).toBeFocused();
  }
});

test('double taps are not two quick taps on different places: both count', async ({ page }) => {
  const centre = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.setViewportSize({ width: 375, height: 800 }); // both places must be on the screen without scrolling
  await openStub(page, 0);
  await expect(nextButton(page)).toBeInViewport({ ratio: 1 });
  const [option, next] = [await centre(options(page).last()), await centre(nextButton(page))];
  await page.reload();
  await expect(options(page)).toHaveCount(4);
  await page.touchscreen.tap(...option);
  await page.waitForTimeout(60);
  await page.touchscreen.tap(...next);
  await expect(heading(page)).toHaveText('Question 2 of 2');
});

test('double taps on "Back to Today" do nothing on Today', async ({ page }) => {
  const sent: string[] = [];
  page.on('request', (r) => r.method() === 'POST' && sent.push(r.url()));
  for (const gap of gaps) {
    await openStub(page, 1);
    await page.getByRole('button', { name: 'See results' }).tap();
    await expect(heading(page)).toHaveText('You got 2 of 2');
    // Today has nothing to tap at the height of this link, so move the link to the height of its first button.
    await page.addStyleTag({ content: 'app-results + a { margin-top: -1.5rem; }' });
    sent.length = 0;
    const place = await doubleTap(page, 'Back to Today', gap);
    await expect(heading(page)).toHaveText('Today');
    expect(await controlAt(page, place)).toMatch(/^(Mixed practice|Choose a topic|Sign out)$/);
    expect(page.url(), `${gap} ms`).toMatch(/:\d+\/$/);
    expect(sent, `${gap} ms`).toEqual([]);
  }
});
