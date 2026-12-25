// Lessons on a phone. Every reply is a stub, except in the last test, which uses the real API.
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import type { LessonPlace } from '../shared/lesson-progress.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { faintTexts, heading, nextButton, options, pageFits } from './page-checks.js';

const slug = 'must-be-true';
const address = `/lessons/${slug}`;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page) => page.locator('app-sorter .card');
const reply = (page: Page) => page.locator('app-sorter [role=status]');
const bucket = (page: Page, index: number) => page.locator('app-sorter .bucket').nth(index);
/** A person needs a moment to see what is new. A faster tap at the same spot counts as a double tap. */
const look = (page: Page) => page.waitForTimeout(450);

const right: Feedback = {
  correct: true, chosen: 1, answer: 1, solution: 'Short.', trap: null, source: null, xp: 0, card: null, review: null, reason: null,
  rationales: { 1: 'One.', 2: 'Two.', 3: 'Three.', 4: 'Four.' },
};

/** A server that remembers. `offline` cuts every save of her place. */
interface Stub {
  place: LessonPlace | null;
  offline: boolean;
  quiz: QuizSession | null;
  saves: LessonPlace[];
}
async function stub(page: Page, step = 0): Promise<Stub> {
  const server: Stub = { place: { step, completed: false }, offline: false, quiz: null, saves: [] };
  const replies = {
    '/api/auth/get-session': { token: `head.${btoa(JSON.stringify({ sub: 'her-id' }))}.sign` }, // her place is kept under this id
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
    '/api/today': { open: null, due: 0 },
    '/api/topics': { topics: [{ id: 'assumptions', skills: [{ id: 'conclusion-must', live: 10 }] }] },
  };
  for (const [path, json] of Object.entries(replies)) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.route('**/api/lessons', (route) =>
    route.fulfill({ json: { lessons: server.place ? [{ slug, ...server.place }] : [] } }),
  );
  await page.route('**/api/lessons/*', (route) => {
    const place = route.request().postDataJSON() as LessonPlace;
    server.saves.push(place);
    if (server.offline) return route.abort();
    server.place = { step: place.step, completed: place.completed || !!server.place?.completed };
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/sessions', (route) => {
    const { id } = route.request().postDataJSON() as { id: string };
    if (server.quiz?.id !== id)
      server.quiz = {
        id, kind: 'practice', finishedAt: null, feedback: {},
        questions: [1, 2, 3].map((n) => ({
          id: crypto.randomUUID(), version: 1, topic: 'assumptions', skill: 'conclusion-must', stem: `Which one must be true? (${n})`,
          stimulus: null, options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
        })),
      };
    return route.fulfill({ json: server.quiz });
  });
  await page.route('**/api/sessions/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/finish')) return route.fulfill({ json: { answered: 3, correct: 3 } });
    if (!pathname.endsWith('/answers')) return route.fulfill({ json: server.quiz });
    server.quiz!.feedback[route.request().postDataJSON().questionId] = right;
    return route.fulfill({ json: right });
  });
  return server;
}
async function open(page: Page, title: string) {
  await page.goto(address);
  await expect(heading(page)).toHaveText(title);
}

const buckets = ['Must be true', 'Could be true', 'Contradicted'];
/** The right bucket of each conclusion, by step. */
const answers: Record<number, number[]> = { 1: [0, 1, 2], 3: [0, 1, 1, 2] };

async function sortByTap(page: Page, step: number) {
  for (const [index, target] of answers[step]!.entries()) {
    await expect(page.getByText(`Conclusion ${index + 1} of ${answers[step]!.length}`)).toBeVisible();
    await look(page);
    await button(page, buckets[target]!).tap();
    await expect(reply(page)).toContainText(`✓ ${buckets[target]}.`);
    await look(page);
    if (index < answers[step]!.length - 1) await button(page, 'Next conclusion').tap();
  }
}

type Point = { x: number; y: number };
const middle = async (page: Page, what: ReturnType<Page['locator']>): Promise<Point> => {
  const box = (await what.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** Presses on the card and moves to a place in small steps. Returns functions to move on and to let go. */
const drags = {
  mouse: async (page: Page, to: Point) => {
    const from = await middle(page, card(page));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const move = (to: Point) => page.mouse.move(to.x, to.y, { steps: 12 });
    await move(to);
    return { move, letGo: () => page.mouse.up() };
  },
  touch: async (page: Page, to: Point) => {
    let from = await middle(page, card(page));
    const client = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: Point[]) =>
      client.send('Input.dispatchTouchEvent', { type, touchPoints });
    await send('touchStart', [from]);
    const move = async (to: Point) => {
      for (let i = 1; i <= 12; i++)
        await send('touchMove', [{ x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 }]);
      from = to;
    };
    await move(to);
    return { move, letGo: () => send('touchEnd', []) };
  },
};

for (const [way, drag] of Object.entries(drags))
  test(`the sorter works by ${way} drag alone, and a card let go outside changes nothing`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 }); // the whole puzzle must be on the screen
    await stub(page);
    await open(page, 'Step 1 of 6');
    const text = await card(page).textContent();

    // Over a bucket, then outside of all. The CDK still names that bucket.
    const { move, letGo } = await drag(page, await middle(page, bucket(page, 0)));
    await expect(bucket(page, 0)).toHaveClass(/under/);
    await move({ x: 100, y: 10 });
    await expect(page.locator('.under')).toHaveCount(0);
    await letGo();
    await expect(page.locator('.cdk-drag-preview')).toHaveCount(0);
    await expect(card(page)).toHaveText(text!);
    await expect(reply(page)).toHaveText('');

    for (const [index, target] of answers[1]!.entries()) {
      await expect(page.getByText(`Conclusion ${index + 1} of 3`)).toBeVisible();
      const wrong = (target + 1) % 3;
      await (await drag(page, await middle(page, bucket(page, wrong)))).letGo();
      await expect(reply(page)).toContainText(`✗ Not “${buckets[wrong]}”.`);
      await expect(card(page)).toBeVisible();
      await (await drag(page, await middle(page, bucket(page, target)))).letGo();
      await expect(reply(page)).toContainText(`✓ ${buckets[target]}.`);
      await expect(card(page)).toHaveCount(0);
      await expect(bucket(page, target).locator('li')).toHaveCount(1);
      await look(page);
      await button(page, index < 2 ? 'Next conclusion' : 'Continue').tap();
    }
    await expect(heading(page)).toHaveText('Step 2 of 6');
  });

test('the sorter works by keyboard alone', async ({ page }) => {
  await stub(page);
  await open(page, 'Step 1 of 6');
  await expect(heading(page)).toBeFocused();
  const tabTo = async (name: string) => {
    for (let i = 0; i < 8 && !(await button(page, name).evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(button(page, name)).toBeFocused();
  };
  for (const [index, target] of answers[1]!.entries()) {
    await expect(page.getByText(`Conclusion ${index + 1} of 3`)).toBeVisible();
    if (index > 0) await expect(card(page)).toBeFocused();
    const wrong = target === 2 ? 0 : target + 1;
    await tabTo(buckets[Math.min(target, wrong)]!);
    if (target === 2) {
      await page.keyboard.press('Space');
      await expect(reply(page)).toContainText('✗ Not');
      await tabTo(buckets[target]!);
    }
    await page.keyboard.press('Enter');
    await expect(reply(page)).toContainText('✓');
    await tabTo(index < 2 ? 'Next conclusion' : 'Continue');
    await page.keyboard.press('Enter');
  }
  await expect(heading(page)).toHaveText('Step 2 of 6');
  await expect(heading(page)).toBeFocused();
});

test('a refresh returns to every step, also right after the tap and after a failed save', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await stub(page);
  server.place = null;
  const returnsTo = async (title: string) => {
    await expect(heading(page)).toHaveText(title);
    await page.reload();
    await expect(heading(page)).toHaveText(title);
    await look(page);
  };
  await open(page, 'Step 1 of 6');
  await returnsTo('Step 1 of 6');
  await sortByTap(page, 1);
  await button(page, 'Continue').tap();
  await returnsTo('Step 2 of 6');

  // No connection: she goes on, and the refresh sends the place once there is one again.
  server.offline = true;
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 3 of 6');
  await expect.poll(() => server.saves.length).toBeGreaterThan(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(server.place).toEqual({ step: 1, completed: false });
  server.offline = false;
  await returnsTo('Step 3 of 6');
  expect(server.place).toEqual({ step: 2, completed: false });
  await sortByTap(page, 3);

  // The page closes before the save has left.
  await button(page, 'Continue').evaluate((b: HTMLButtonElement) => {
    b.click();
    location.reload();
  });
  await returnsTo('Step 4 of 6');
  await button(page, 'Continue').tap();

  await returnsTo('Question 1 of 3');
  const { id } = server.quiz!;
  await options(page).first().tap();
  await expect(nextButton(page)).toBeVisible();
  await page.reload();
  await expect(page.locator('app-result-panel .status')).toHaveText(/orrect/);
  await expect(heading(page)).toHaveText('Question 1 of 3');
  for (const last of [false, true]) {
    await nextButton(page).tap();
    await look(page);
    await options(page).first().tap();
    await expect(button(page, last ? 'See results' : 'Next question')).toBeVisible();
    await look(page);
  }
  await button(page, 'See results').tap();
  server.quiz!.finishedAt = '2027-01-05T00:00:00.000Z';
  await returnsTo('You got 3 of 3');
  expect(server.quiz!.id).toBe(id);
  await button(page, 'Continue').tap();
  await returnsTo('Step 6 of 6');

  // The last save fails, and a refresh sends it.
  server.offline = true;
  await button(page, 'Finish lesson').tap();
  await expect(button(page, 'Try again')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  server.offline = false;
  await page.goto('/lessons');
  await expect(page.getByRole('listitem')).toContainText('✓ Done');
  expect(server.place).toEqual({ step: 0, completed: true });
});

test('a double tap on "Continue" moves one step, and one on "Finish lesson" finishes once', async ({ page }) => {
  const server = await stub(page);
  const doubleTap = async (name: string, gap: number) => {
    await button(page, name).scrollIntoViewIfNeeded();
    const { x, y } = await middle(page, button(page, name));
    await look(page);
    const first = page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    await Promise.all([first, page.touchscreen.tap(x, y)]);
    await look(page);
  };
  for (const gap of [60, 120, 200, 300]) {
    server.place = { step: 1, completed: false };
    await open(page, 'Step 2 of 6');
    await doubleTap('Continue', gap);
    await expect(heading(page), `${gap} ms`).toHaveText('Step 3 of 6');
    await expect(reply(page), `${gap} ms`).toHaveText('');
  }
  server.place = { step: 5, completed: false };
  await open(page, 'Step 6 of 6');
  server.saves.length = 0;
  await doubleTap('Finish lesson', 60);
  await expect(heading(page)).toHaveText('Lesson finished');
  await expect(heading(page)).toBeFocused();
  expect(server.saves).toEqual([{ step: 0, completed: true }]);
});

test('if the lesson files cannot load, it says so, and "Try again" loads them', async ({ page }) => {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const server = await stub(page);
    server.place = null;
    await page.goto('/');
    await expect(heading(page)).toHaveText('Today');
    await page.route(/\.js(\?|$)/, (route) => route.abort());
    await page.getByRole('link', { name: 'Lessons' }).tap();
    await expect(heading(page)).toHaveText('The lessons could not load');
    await looksRight(page, `not-loaded-${colorScheme}`, 2);
    await page.unroute(/\.js(\?|$)/);
    await look(page);
    await button(page, 'Try again').tap();
    await expect(heading(page)).toHaveText('Lessons');
    await expect(page).toHaveURL(/\/lessons$/);
  }
});

async function looksRight(page: Page, name: string, atLeast = 3) {
  const { checked, faint } = await faintTexts(page);
  expect(checked, name).toBeGreaterThan(atLeast - 1);
  expect(faint, name).toEqual([]);
  expect(await pageFits(page), name).toBe(true);
  await page.screenshot({ path: `test-results/lesson-${name}.png`, fullPage: true });
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`the lesson screens fit 375px in ${colorScheme}, with reduced motion`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const server = await stub(page, 2);
    const shot = (name: string, atLeast?: number) => looksRight(page, `${name}-${colorScheme}`, atLeast);
    await page.goto('/lessons');
    await expect(page.getByRole('listitem')).toContainText('Step 3 of 6');
    await shot('list');

    await page.getByRole('link', { name: 'Must it be true?' }).tap();
    await expect(heading(page)).toHaveText('Step 3 of 6');
    await shot('sorter');
    await look(page);
    await button(page, 'Contradicted').tap();
    await expect(reply(page)).toContainText('✗');
    await shot('sorter-wrong');
    await bucket(page, 1).scrollIntoViewIfNeeded();
    const { letGo } = await drags.mouse(page, await middle(page, bucket(page, 1)));
    await expect(bucket(page, 1)).toHaveClass(/under/);
    expect(await pageFits(page)).toBe(true);
    await page.screenshot({ path: `test-results/lesson-sorter-dragging-${colorScheme}.png` });
    await page.mouse.move(370, 300, { steps: 5 }); // half of the card is off the screen
    expect(await pageFits(page)).toBe(true);
    await page.mouse.move(370, 5);
    await letGo();
    await sortByTap(page, 3);
    await shot('sorter-done');
    expect(await reply(page).evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
    await button(page, 'Continue').tap();

    await expect(heading(page)).toHaveText('Step 4 of 6');
    await shot('rule');
    server.place = { step: 5, completed: false };
    await page.reload();
    await expect(heading(page)).toHaveText('Step 6 of 6');
    await shot('recap');
    server.offline = true;
    await button(page, 'Finish lesson').tap();
    await expect(button(page, 'Try again')).toBeVisible();
    await shot('not-saved');
    server.offline = false;
    await button(page, 'Try again').tap();
    await expect(heading(page)).toHaveText('Lesson finished');
    await shot('finished', 3);

    server.place = { step: 4, completed: true };
    server.quiz = null;
    await page.goto(address);
    await expect(heading(page)).toHaveText('Question 1 of 3');
    server.quiz!.finishedAt = '2027-01-05T00:00:00.000Z';
    await page.reload();
    await expect(heading(page)).toHaveText('You got 3 of 3');
    await expect(page.getByRole('link')).toHaveText(['← Today']); // the lesson is not finished
    await shot('score', 2);
  });

test.describe('with the real API', () => {
  process.loadEnvFile('.env.development.local');
  const { NEON_BRANCH, E2E_PASSWORD, OWNER_DATABASE_URL } = process.env;
  if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');
  const email = 'member@example.com';
  const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
  const started = new Set<string>();

  /** Her place in this lesson and its XP, for this test account only. */
  const forget = async () => {
    const her = `user_id = (select id::text from neon_auth."user" where email = $1)`;
    await owner.query(`delete from learner.lesson_progress where ${her} and lesson_slug = $2`, [email, slug]);
    await owner.query(`delete from learner.xp_events where ${her} and kind = 'lesson' and ref = $2`, [email, slug]);
  };
  test.beforeAll(async () => {
    await owner.connect();
    await forget();
  });
  // As in practice.spec.ts: her practice, with the mistakes and XP that come from it alone.
  test.afterAll(async () => {
    await forget();
    const ids = [[...started]];
    for (const [table, question] of [
      ['mistake_changes', 'm.question_id::text'], ['mistakes', 'm.question_id::text'], ['xp_events', `split_part(m.ref, ':', 1)`],
    ])
      await owner.query(
        `delete from learner.${table} m where exists (select 1 from learner.attempts a
             where a.user_id = m.user_id and a.question_id::text = ${question} and a.session_id = any($1))
           and not exists (select 1 from learner.attempts a
             where a.user_id = m.user_id and a.question_id::text = ${question} and a.session_id <> all($1))`,
        ids,
      );
    await owner.query('delete from learner.attempts where session_id = any($1)', ids);
    await owner.query('delete from learner.sessions where id = any($1)', ids);
    await owner.end();
  });

  test('the whole lesson: a refresh at each step, no answer before it is saved, and 40 XP once', async ({ page }) => {
    test.setTimeout(120_000);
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

    /** Every reply that came before an answer of this practice was saved. */
    const early: Promise<string>[] = [];
    let mayTell = false;
    page.on('response', (response) => {
      if (!mayTell && /\/api\/(sessions|topics|lessons)/.test(response.url())) early.push(response.text().catch(() => ''));
    });
    page.on('request', (request) => {
      if (request.method() !== 'POST') return;
      if (request.url().endsWith('/api/sessions')) started.add(request.postDataJSON().id);
      if (request.url().endsWith('/answers')) mayTell = true;
    });
    const returnsTo = async (title: string) => {
      await expect(heading(page)).toHaveText(title);
      await page.reload();
      await expect(heading(page)).toHaveText(title);
      await look(page);
    };

    await page.goto('/');
    await page.getByRole('link', { name: 'Lessons' }).tap();
    await expect(heading(page)).toHaveText('Lessons');
    await look(page);
    await page.getByRole('link', { name: 'Must it be true?' }).tap();
    await returnsTo('Step 1 of 6');
    await sortByTap(page, 1);
    await button(page, 'Continue').tap();
    await returnsTo('Step 2 of 6');
    await button(page, 'Continue').tap();
    await returnsTo('Step 3 of 6');
    await sortByTap(page, 3);
    await button(page, 'Continue').tap();
    await returnsTo('Step 4 of 6');
    await button(page, 'Continue').tap();
    await returnsTo('Question 1 of 3');

    const stem = await page.locator('.stem').textContent();
    const replies = (await Promise.all(early)).join('\n');
    expect(replies).toContain('"questions"');
    expect(replies).not.toMatch(/"(correct|rationales?|solution|answer|trap)"/);
    for (let number = 1; number <= 3; number++) {
      await expect(heading(page)).toHaveText(`Question ${number} of 3`);
      await look(page);
      await options(page).first().tap();
      await expect(page.locator('app-result-panel .status')).toHaveText(/orrect/);
      if (number === 1) {
        await page.reload();
        await expect(page.locator('app-result-panel .status')).toHaveText(/orrect/);
        expect(await page.locator('.stem').textContent()).toBe(stem);
        await look(page);
      }
      await button(page, number < 3 ? 'Next question' : 'See results').tap();
    }
    await expect(heading(page)).toHaveText(/^You got \d of 3$/);
    await returnsTo((await heading(page).textContent())!);
    expect(started.size).toBe(1);
    await button(page, 'Continue').tap();
    await returnsTo('Step 6 of 6');
    await button(page, 'Finish lesson').tap();
    await expect(heading(page)).toHaveText('Lesson finished');
    await look(page);
    await page.getByRole('link', { name: 'All lessons' }).tap();
    await expect(page.getByRole('listitem')).toContainText('✓ Done');
    const { rows } = await owner.query(
      `select xp from learner.xp_events where kind = 'lesson' and ref = $2
         and user_id = (select id::text from neon_auth."user" where email = $1)`,
      [email, slug],
    );
    expect(rows).toEqual([{ xp: 40 }]);
  });
});
