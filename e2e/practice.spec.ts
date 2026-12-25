import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import pg from 'pg';
import type { NewAnswer, QuizSession } from '../shared/quiz.js';
import { faintTexts, heading, nextButton, options, pageFits } from './page-checks.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, E2E_PASSWORD, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

const email = 'member@example.com';
// One sign-in for the whole file, kept in memory because it is a secret.
let cookies: Awaited<ReturnType<ReturnType<Page['context']>['cookies']>>;
const started = new Set<string>();
const reported = new Set<string>();
const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });

test.beforeAll(async ({ browser }) => {
  await owner.connect();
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
    if (request.method() !== 'POST') return;
    if (request.url().endsWith('/api/sessions')) started.add(request.postDataJSON().id);
    if (request.url().endsWith('/api/reports')) reported.add(request.postDataJSON().id);
  });
  await context.addCookies(cookies);
});

test.afterAll(async () => {
  await owner.query('delete from learner.reports where id = any($1)', [[...reported]]);
  // Her mistakes, but only those that come from these practices alone.
  for (const table of ['mistake_changes', 'mistakes'])
    await owner.query(
      `delete from learner.${table} m where exists (select 1 from learner.attempts a
           where a.user_id = m.user_id and a.question_id = m.question_id and a.session_id = any($1))
         and not exists (select 1 from learner.attempts a
           where a.user_id = m.user_id and a.question_id = m.question_id and a.session_id <> all($1))`,
      [[...started]],
    );
  // The XP of the questions, under the same condition.
  await owner.query(
    `delete from learner.xp_events e where exists (select 1 from learner.attempts a
         where a.user_id = e.user_id and a.question_id::text = split_part(e.ref, ':', 1) and a.session_id = any($1))
       and not exists (select 1 from learner.attempts a
         where a.user_id = e.user_id and a.question_id::text = split_part(e.ref, ':', 1) and a.session_id <> all($1))`,
    [[...started]],
  );
  await owner.query('delete from learner.attempts where session_id = any($1)', [[...started]]);
  await owner.query('delete from learner.sessions where id = any($1)', [[...started]]);
  await owner.end();
});

const status = (page: Page) => page.locator('app-result-panel .status');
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

/** The place on the screen, from 0, of the right option of each question. */
async function rightPlaces(session: QuizSession): Promise<number[]> {
  const { rows } = await owner.query<{ id: string; position: number }>(
    'select question_id as id, position from public.question_options where is_correct and question_id = any($1)',
    [session.questions.map((q) => q.id)],
  );
  return session.questions.map((q) => {
    const { position } = rows.find((r) => r.id === q.id)!;
    return q.options.findIndex((o) => o.position === position);
  });
}

test('a practice from Today to its score: verdicts, refreshes, and "Continue" for the open one', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  expect(new Set(session.questions.map((q) => q.id)).size).toBe(10);
  const right = await rightPlaces(session);
  const isMiss = (number: number) => number === 2 || number === 5 || number === 9;

  const explains = async (miss: boolean) => {
    await page.getByRole('button', { name: 'Explain more' }).tap();
    await expect(page.getByRole('heading', { name: 'Why the correct answer is right' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Why your answer is wrong' })).toHaveCount(miss ? 1 : 0);
    await look(page); // "Next question" may be where that button was
  };

  for (let number = 1; number <= 10; number++) {
    await expectNewQuestion(page, number);
    await expect(heading(page)).toBeInViewport();
    await expect(status(page)).toHaveText('');
    await expect(page).toHaveURL(new RegExp(`\\?q=${session.questions[number - 1]!.id}$`));
    await look(page);
    if (number === 3) {
      const before = await shown(page);
      await page.reload();
      await expect(heading(page)).toHaveText('Question 3 of 10');
      expect(await shown(page)).toEqual(before);
    }
    const place = right[number - 1]!;
    await options(page).nth(isMiss(number) ? (place + 1) % 4 : place).tap();
    await expect(status(page)).toHaveText(isMiss(number) ? /^\s*Not correct\. The correct answer is: / : 'Correct');
    await expect(options(page).nth(place)).toContainText(isMiss(number) ? '✓ Correct answer' : '✓ Correct');
    if (number === 1) await explains(false);

    if (number === 2) {
      const before = await page.getByRole('main').innerText();
      await page.reload();
      await expect(status(page)).toContainText('Not correct');
      expect(await page.getByRole('main').innerText()).toBe(before);
      await explains(true);
    }
    if (number === 3) {
      await page.goto('/');
      const link = page.getByRole('link', { name: 'Continue your practice (3 of 10 answered)' });
      await expect(link).toBeVisible();
      await look(page);
      await link.tap();
    } else if (number < 10) await nextButton(page).tap();
  }

  await expect(nextButton(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'See results' }).tap();
  await expect(heading(page)).toHaveText('You got 7 of 10');
  await expect(heading(page)).toBeFocused();
  await page.reload();
  await expect(heading(page)).toHaveText('You got 7 of 10');
  await look(page);
  const today = page.waitForResponse('**/api/today');
  await page.getByRole('link', { name: 'Back to Today' }).tap();
  await expect(heading(page)).toHaveText('Today');
  expect((await (await today).json()).open?.id).not.toBe(session.id);

  const { rows } = await owner.query(
    'select count(*)::int as saved, sum(correct::int)::int as correct from learner.attempts where session_id = $1',
    [session.id],
  );
  expect(rows).toEqual([{ saved: 10, correct: 7 }]);
});

test('without a connection the answer waits, also through a closed tab, and is saved once', async ({ page, context }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  const address = '**/api/sessions/*/answers';
  const sent: NewAnswer[] = [];
  const times: number[] = [];
  const cut = (route: Route) => {
    sent.push(route.request().postDataJSON());
    times.push(Date.now());
    return route.abort();
  };
  await page.route(address, cut);
  await options(page).nth(1).tap();
  await expect(status(page)).toHaveText('Checking your answer…');
  const again = page.getByRole('button', { name: 'Try again' });
  await expect(again).toBeVisible();
  expect(new Set(sent.map((a) => a.id)).size).toBe(1);
  expect(times.slice(1).map((t, i) => Math.floor((t - times[i]!) / 1000))).toEqual([1, 2, 4]);
  await expect(options(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page)).toHaveText('');
  await expect(page.locator('app-explanation, .verdict')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  await page.close();

  const reopened = await context.newPage();
  await reopened.route(address, (route) => (sent.length < 9 ? cut(route) : route.fallback()));
  await reopened.goto(`/practice/${session.id}`);
  await expect(options(reopened).nth(1)).toHaveAttribute('aria-pressed', 'true');
  const retry = reopened.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  expect(sent).toHaveLength(8);
  expect(new Set(sent.map((a) => a.id)).size).toBe(1);
  await reopened.unroute(address);
  await retry.tap();
  await expect(status(reopened)).toHaveText(/orrect/);
  await expect(status(reopened)).toBeFocused();
  expect(await reopened.evaluate(() => localStorage.length)).toBe(0);
  const { rows } = await owner.query('select id from learner.attempts where session_id = $1', [session.id]);
  expect(rows).toEqual([{ id: sent[0]!.id }]);
});

test('she can leave before an answer and while one is being saved, and goes on where she was', async ({ page }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  const leave = () => page.getByRole('link', { name: 'Today', exact: true }).tap();
  const goOn = page.getByRole('link', { name: 'Continue your practice (0 of 10 answered)' });
  await leave();
  await look(page);
  await goOn.tap();
  await expectNewQuestion(page, 1);
  await look(page);

  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/sessions/*/answers', async (route) => {
    await released;
    await route.continue();
  });
  await options(page).first().tap();
  await leave();
  await expect(goOn).toBeVisible();
  const saved = page.waitForResponse('**/api/sessions/*/answers');
  release();
  expect((await saved).status()).toBe(200);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('unsent:')))).toEqual([]);
  await expect(heading(page)).toHaveText('Today');
  await page.getByRole('link', { name: 'Continue your practice (1 of 10 answered)' }).tap(); // Today has counted again
  await expectNewQuestion(page, 2);
  const { rows } = await owner.query('select question_id as id from learner.attempts where session_id = $1', [session.id]);
  expect(rows).toEqual([{ id: session.questions[0]!.id }]);
});

test('a refresh brings back the verdict, even if an earlier question was hidden', async ({ page }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  await options(page).first().tap();
  await nextButton(page).tap();
  await expectNewQuestion(page, 2);
  await look(page);
  await options(page).nth(2).tap();
  await expect(status(page)).toHaveText(/orrect/);
  const before = { ...(await shown(page)), heading: 'Question 1 of 9', verdict: await status(page).textContent() };
  await page.route(`**/api/sessions/${session.id}`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as QuizSession;
    await route.fulfill({ response, json: { ...body, questions: body.questions.slice(1) } });
  });
  await page.reload();
  await expect(status(page)).toHaveText(/orrect/);
  expect({ ...(await shown(page)), verdict: await status(page).textContent() }).toEqual(before);
});

test('a miss, its reason and note, a retry without the answer, and its review when it is due', async ({ page }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  const { id } = session.questions[0]!;
  const [right] = await rightPlaces(session);
  await options(page).nth((right! + 1) % 4).tap();
  const rushed = page.getByRole('button', { name: 'Rushed' });
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await rushed.tap();
  await expect(rushed).toHaveAttribute('aria-pressed', 'true');
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(rushed).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/');
  await page.getByRole('link', { name: 'Mistake Notebook' }).tap();
  await page.getByRole('combobox', { name: /^Reason/ }).selectOption('Rushed');
  await expect(page).toHaveURL(/\?reason=rushed$/);
  const card = page.locator(`li a[href*="${id}"]`);
  await expect(card).toContainText('Next review');
  await look(page);
  await card.tap();
  await expect(heading(page)).toBeFocused();
  await expect(page.locator('.verdict')).toHaveCount(2);
  await page.getByLabel('Your note').fill('Read the last line first.');
  await look(page); // "Save note" may be where the card was
  await page.getByRole('button', { name: 'Save note' }).tap();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Your note')).toHaveValue('Read the last line first.');

  /** Opens a review, and returns the ids of its questions. Nothing is revealed. */
  const opensReview = async (name: string | RegExp) => {
    const ids: string[][] = [];
    const replies = [
      page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/sessions')),
      page.waitForResponse((r) => r.request().method() === 'GET' && r.url().includes('/api/sessions/')),
    ];
    await page.getByRole('button', { name }).tap();
    for (const reply of replies) {
      const text = await (await reply).text();
      const review = JSON.parse(text) as QuizSession;
      expect(review).toMatchObject({ kind: 'review', feedback: {} });
      ids.push(review.questions.map((q) => q.id));
      expect(text).not.toMatch(/"(correct|rationales?|solution|answer|trap)"/);
    }
    await expect(heading(page)).toHaveText(/^Question 1 of/);
    await expect(options(page)).toHaveCount(4);
    await expect(page.locator('[aria-pressed=true], .verdict, app-explanation')).toHaveCount(0);
    expect(ids[1]).toEqual(ids[0]);
    return ids[0];
  };
  expect(await opensReview('Retry')).toEqual([id]);

  // Its day has come. Another run of these tests, at the same time, may have made one more review due.
  await owner.query(
    `update learner.mistakes m set due_on = '2000-01-01' from learner.sessions x
     where x.id = $1 and m.user_id = x.user_id and m.question_id = $2`,
    [session.id, id],
  );
  await page.goto('/');
  expect(await opensReview(/^Start reviews \(\d+ due\)$/)).toContain(id);
});

test('a report is saved once, by tap', async ({ page }) => {
  await page.goto('/');
  const session = await opensPractice(page, () => page.getByRole('button', { name: 'Mixed practice' }).tap());
  await page.getByRole('button', { name: 'Report a problem' }).tap();
  await page.getByLabel('The question is unclear').tap();
  await page.getByLabel('Note (optional)').fill('Two options look right.');
  await page.getByRole('button', { name: 'Send', exact: true }).tap();
  await expect(page.getByText('Your report was sent.')).toBeFocused();
  const { rows } = await owner.query(
    'select question_id, version, reason, note from learner.reports where id = any($1) and question_id = $2',
    [[...reported], session.questions[0]!.id],
  );
  expect(rows).toEqual([{
    question_id: session.questions[0]!.id, version: session.questions[0]!.version,
    reason: 'unclear', note: 'Two options look right.',
  }]);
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

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 12 && !(await target.evaluate((e) => e === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
}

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
    await expect(options(page).first()).toBeFocused();
    await tabTo(page, nextButton(page)); // past the other options, the explanation and its source
    await page.keyboard.press('Enter');
    await expectNewQuestion(page, number + 1);
  }

  const report = page.getByRole('button', { name: 'Report a problem' });
  await tabTo(page, report);
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByLabel('The answer seems wrong'));
  await page.keyboard.press('ArrowDown');
  await expect(page.getByLabel('The question is unclear')).toBeChecked();
  await tabTo(page, page.getByRole('button', { name: 'Cancel' }));
  await page.keyboard.press('Enter');
  await expect(report).toBeFocused();
  await page.keyboard.press('Enter');
  await tabTo(page, page.getByLabel('The answer seems wrong'));
  await page.keyboard.press('Space');
  await tabTo(page, page.getByRole('button', { name: 'Send', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Your report was sent.')).toBeFocused();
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

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Today, topics and player fit 375px in ${colorScheme}, with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async (name: string) => {
      const { checked, faint } = await faintTexts(page);
      expect(checked).toBeGreaterThan(name === 'results' ? 1 : 3);
      expect(faint).toEqual([]);
      expect(await pageFits(page)).toBe(true);
      const buttons = page.getByRole('main').getByRole('button');
      expect(new Set(await buttons.evaluateAll((all) => all.map((b) => getComputedStyle(b).transitionDuration)))).toEqual(
        new Set(name === 'results' ? [] : ['0s']),
      );
      await page.screenshot({ path: `test-results/practice-${name}-${colorScheme}.png`, fullPage: true });
    };
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Choose a topic' })).toBeVisible();
    await check('today');
    await page.getByRole('link', { name: 'Choose a topic' }).tap();
    const topic = page.getByRole('button', { name: 'Reading comprehension' });
    await expect(topic).toBeVisible();
    await check('topics');
    const session = await opensPractice(page, () => topic.tap());
    await check('question');

    const [first, second] = await rightPlaces(session);
    const address = '**/api/sessions/*/answers';
    await page.route(address, (route) => route.abort()); // it tries for 7 seconds
    await options(page).nth((first! + 1) % 4).tap();
    await expect(status(page)).toHaveText('Checking your answer…');
    await check('checking');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await check('unsaved');
    await page.unroute(address);
    await page.getByRole('button', { name: 'Try again' }).tap();
    await expect(status(page)).toContainText('Not correct');
    await page.getByRole('button', { name: 'Explain more' }).tap();
    await page.getByText('Why the other options are wrong').tap();
    await check('wrong');

    await nextButton(page).tap();
    await expectNewQuestion(page, 2);
    await look(page);
    await options(page).nth(second!).tap();
    await expect(status(page)).toHaveText('Correct');
    await page.getByRole('button', { name: 'Report a problem' }).tap();
    await look(page);
    await page.getByRole('button', { name: 'Send', exact: true }).tap();
    await expect(page.getByRole('alert')).toContainText('Choose one');
    await check('right-and-report');

    const answered = { answered: 10, correct: 7 };
    await page.route('**/api/sessions/*/finish', (route) => route.fulfill({ json: answered }));
    await page.route(`**/api/sessions/${session.id}`, async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), finishedAt: new Date().toISOString() } });
    });
    await page.reload();
    await expect(heading(page)).toHaveText('You got 7 of 10');
    await check('results');
    await page.goto('/');
    await expect(page.getByRole('link', { name: /^Continue your practice/ })).toBeVisible();
    await check('today-continue');
  });
}
