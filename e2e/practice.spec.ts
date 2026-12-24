import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import type { QuizSession } from '../shared/quiz.js';
import { faintTexts, pageFits } from './page-checks.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, E2E_PASSWORD, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

const email = 'member@example.com';
// One sign-in for the whole file, kept in memory because it is a secret.
let cookies: Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>;
const started = new Set<string>();

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/');
  // The password goes in as an argument, because a failed `fill` would print it.
  const signIn = () =>
    page.evaluate(
      async (body) =>
        (await fetch('/api/auth/sign-in/email', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        })).status,
      { email, password: E2E_PASSWORD! },
    );
  let status = await signIn();
  if (status === 429) {
    await page.waitForTimeout(10_000);
    status = await signIn();
  }
  expect(status).toBe(204);
  cookies = await page.context().cookies();
  await page.close();
});

test.beforeEach(async ({ page, context }) => {
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/sessions')) started.add(request.postDataJSON().id);
  });
  await context.addCookies(cookies);
});

test.afterAll(async () => {
  const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
  await owner.connect();
  await owner.query('delete from learner.sessions where id = any($1)', [[...started]]);
  await owner.end();
});

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const options = (page: Page) => page.getByRole('group').getByRole('button');
const nextButton = (page: Page) => page.getByRole('button', { name: 'Next question' });
const shown = async (page: Page) => ({
  heading: await heading(page).textContent(),
  stem: await page.locator('.stem').textContent(),
  options: await options(page).allTextContents(),
});

/** Does something that opens a practice, and returns the reply that the player used. */
async function opensPractice(page: Page, action: () => Promise<void>): Promise<QuizSession> {
  const reply = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/sessions/'));
  await action();
  const session = (await (await reply).json()) as QuizSession;
  await expect(heading(page)).toHaveText('Question 1 of 10');
  await look(page);
  return session;
}

/** A person needs a moment to see the new screen. Faster taps at the same spot count as a double tap. */
const look = (page: Page) => page.waitForTimeout(450);

async function expectNewQuestion(page: Page, number: number) {
  await expect(heading(page)).toHaveText(`Question ${number} of 10`);
  await expect(heading(page)).toBeFocused();
  await expect(options(page)).toHaveCount(4);
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(0);
  await expect(nextButton(page)).toHaveCount(0);
}

test('one tap on Today opens 10 mixed questions, a refresh keeps the place, and the last leads back', async ({ page }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  expect(new Set(session.questions.map((q) => q.id)).size).toBe(10);

  for (let number = 1; number < 10; number++) {
    await expectNewQuestion(page, number);
    await look(page);
    if (number === 3) {
      const before = await shown(page);
      expect(page.url()).toMatch(/\?q=3$/);
      await page.reload();
      await expect(heading(page)).toHaveText('Question 3 of 10');
      expect(await shown(page)).toEqual(before);
    }
    await options(page).nth(number % 4).tap();
    await expect(options(page).nth(number % 4)).toHaveAttribute('aria-pressed', 'true');
    await nextButton(page).tap();
  }
  await expectNewQuestion(page, 10);
  await expect(heading(page)).toBeInViewport();
  await look(page);
  await options(page).first().tap();
  await expect(nextButton(page)).toHaveCount(0);
  await page.getByRole('link', { name: 'Back to Today' }).tap();
  await expect(heading(page)).toHaveText('Today');
});

test('a topic opens 10 questions of that topic only', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Choose a topic' }).tap();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([
    'Verbal Ability', 'Numerical Ability', 'Analytical Ability', 'General Information',
  ]);
  const topics = page.getByRole('main').getByRole('button');
  await expect(topics).toHaveCount(17);
  const session = await opensPractice(page, () => topics.filter({ hasText: 'Data interpretation' }).tap());
  expect(session.questions.map((q) => q.topic)).toEqual(Array(10).fill('data-interpretation'));
  // The topic was far down its page, but the question starts at the top.
  expect(await page.evaluate(() => window.scrollY)).toBeLessThan(40);
});

test('works by keyboard', async ({ page }) => {
  await page.goto('/');
  const start = page.getByRole('button', { name: 'Mixed practice' });
  await expect(start).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(start).toBeFocused();
  await opensPractice(page, () => page.keyboard.press('Enter'));
  await expectNewQuestion(page, 1);
  for (const [number, key] of [[1, 'Space'], [2, 'Enter']] as const) {
    // A table may be scrolled by keyboard, so it can come before the options.
    for (let i = 0; i < 3 && !(await options(page).first().evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(options(page).first()).toBeFocused();
    await page.keyboard.press(key);
    await expect(options(page).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(nextButton(page)).toBeVisible();
    for (let i = 0; i < 4; i++) await page.keyboard.press('Tab');
    await expect(nextButton(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expectNewQuestion(page, number + 1);
  }
});

test('after signing in again, the same question is back', async ({ page, context }) => {
  await page.goto('/');
  await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  await options(page).first().tap();
  await nextButton(page).tap();
  await expectNewQuestion(page, 2);
  const before = await shown(page);

  await context.clearCookies();
  await page.reload();
  await page.getByLabel('Email').fill(email);
  // `fill` would print the password if it failed.
  await page.getByLabel('Password').evaluate((input, value) => ((input as HTMLInputElement).value = value), E2E_PASSWORD!);
  const signIn = page.getByRole('button', { name: 'Sign in' });
  await signIn.tap();
  const tooMany = page.getByText('Too many tries');
  await expect(heading(page).filter({ hasText: 'Question' }).or(tooMany)).toBeVisible();
  if (await tooMany.isVisible()) {
    await page.waitForTimeout(10_000);
    await signIn.tap();
  }
  await expect(heading(page)).toHaveText('Question 2 of 10');
  expect(await shown(page)).toEqual(before);
});

test('an unknown practice leads to Today, and a server that fails offers another try', async ({ page }) => {
  await page.goto(`/practice/${crypto.randomUUID()}`);
  await expect(heading(page)).toHaveText('Today');

  const requestId = '3f2b8c1e-5d47-4a90-9e6b-7c1d2f3a4b5c';
  await page.route('**/api/sessions', (route) => route.fulfill({ status: 503, json: { error: 'unavailable', requestId } }));
  await page.getByRole('button', { name: 'Mixed practice' }).tap();
  await expect(page.getByText(requestId)).toBeVisible();
  expect(await pageFits(page)).toBe(true);
  await page.screenshot({ path: 'test-results/practice-failed.png', fullPage: true });
  await page.unroute('**/api/sessions');
  await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
});

test.describe('double taps', () => {
  const gaps = [60, 120, 200, 300];
  // The second stem is longer, so an option of question 2 comes where "Next question" was.
  const stems = ['Which one is right?', 'Which one is right? '.repeat(8).trim()];
  const questions = stems.map((stem) => ({
    id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem, stimulus: null,
    options: [3, 1, 4, 2].map((position) => ({ position, body: `Option ${position}`, visual: null })),
  }));

  async function openStub(page: Page, q: number) {
    const id = crypto.randomUUID();
    await page.route('**/api/sessions/*', (route) =>
      route.fulfill({ json: { id, kind: 'practice', finishedAt: null, questions } }),
    );
    await page.goto(`/practice/${id}?q=${q}`);
    await expect(heading(page)).toHaveText(`Question ${q} of 2`);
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

  test('on "Next question" choose nothing in the new question', async ({ page }) => {
    for (const gap of gaps) {
      await openStub(page, 1);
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

  test('on "Try again" start no practice in the topic list', async ({ page }) => {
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

  test('on "Try again" choose nothing in the player', async ({ page }) => {
    const id = crypto.randomUUID();
    const question = { ...questions[0]!, stem: 'Which one is right? '.repeat(3).trim() };
    for (const gap of gaps) {
      await failsFirst(page, '**/api/sessions/*', { id, kind: 'practice', finishedAt: null, questions: [question] });
      await page.goto(`/practice/${id}`);
      const place = await doubleTap(page, 'Try again', gap);
      expect(await controlAt(page, place)).toMatch(/^Option/);
      await expect(page.locator('[aria-pressed=true]'), `${gap} ms`).toHaveCount(0);
      await expect(heading(page), `${gap} ms`).toBeFocused();
    }
  });

  test('are not two quick taps on different places: both count', async ({ page }) => {
    const centre = async (target: Locator) => {
      const box = (await target.boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await openStub(page, 1);
    const [option, next] = [await centre(options(page).last()), await centre(nextButton(page))];
    await page.reload();
    await expect(options(page)).toHaveCount(4);
    await page.touchscreen.tap(...option);
    await page.waitForTimeout(60);
    await page.touchscreen.tap(...next);
    await expect(heading(page)).toHaveText('Question 2 of 2');
  });

  test('on "Back to Today" do nothing on Today', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 290 }); // brings the link to where Today has a control
    const sent: string[] = [];
    page.on('request', (r) => r.method() === 'POST' && sent.push(r.url()));
    for (const gap of gaps) {
      await openStub(page, 2);
      const place = await doubleTap(page, 'Back to Today', gap);
      await expect(heading(page)).toHaveText('Today');
      expect(await controlAt(page, place)).toMatch(/^(Mixed practice|Choose a topic|Sign out)$/);
      expect(page.url(), `${gap} ms`).toMatch(/:\d+\/$/);
      expect(sent, `${gap} ms`).toEqual([]);
    }
  });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Today, topics and player fit 375px in ${colorScheme}, with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async (name: string) => {
      const { checked, faint } = await faintTexts(page);
      expect(checked).toBeGreaterThan(3);
      expect(faint).toEqual([]);
      expect(await pageFits(page)).toBe(true);
      const button = page.getByRole('main').getByRole('button').first();
      expect(await button.evaluate((b) => getComputedStyle(b).transitionDuration)).toBe('0s');
      await page.screenshot({ path: `test-results/practice-${name}-${colorScheme}.png`, fullPage: true });
    };
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Choose a topic' })).toBeVisible();
    await check('today');
    await page.getByRole('link', { name: 'Choose a topic' }).tap();
    const topic = page.getByRole('button', { name: 'Reading comprehension' });
    await expect(topic).toBeVisible();
    await check('topics');
    await opensPractice(page, () => topic.tap());
    await check('question');
    await options(page).nth(1).tap();
    await expect(nextButton(page)).toBeVisible();
    await check('chosen');
    await page.goto(`${new URL(page.url()).pathname}?q=10`);
    await options(page).first().tap();
    await expect(page.getByRole('link', { name: 'Back to Today' })).toBeVisible();
    await check('last');
  });
}
