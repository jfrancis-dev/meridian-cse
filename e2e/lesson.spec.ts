// Lessons on a phone. Every reply is a stub, except in the last test, which uses the real API.
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import type { LessonPlace } from '../shared/lesson-progress.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { faintTexts, heading, measure, nextButton, options, pageFits } from './page-checks.js';

const slug = 'must-be-true';
const address = `/lessons/${slug}`;
const second = '/lessons/take-it-away';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page) => page.locator('app-sorter .card');
const reply = (page: Page) => page.locator('app-sorter [role=status]');
const bucket = (page: Page, index: number) => page.locator('app-sorter .bucket').nth(index);
/** "Must it be true?" in the list. */
const listed = (page: Page) => page.getByRole('listitem').filter({ hasText: 'Must it be true?' });
/** The server has her newest place, so the stub can forget it. */
const saved = (page: Page) =>
  expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('lesson:')))).toEqual([]);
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
async function stub(page: Page, step = 0, lesson = slug): Promise<Stub> {
  const server: Stub = { place: { step, completed: false }, offline: false, quiz: null, saves: [] };
  const replies = {
    '/api/auth/get-session': { token: `head.${btoa(JSON.stringify({ sub: 'her-id' }))}.sign` }, // her place is kept under this id
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
    '/api/today': { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } },
    '/api/topics': {
      topics: [
        { id: 'assumptions', skills: ['conclusion-must', 'assumption-find', 'assumption-causal', 'argument-evidence'].map((id) => ({ id, live: 10 })) },
        { id: 'logic', skills: ['logic-syllogism', 'logic-conditional', 'logic-ordering'].map((id) => ({ id, live: 10 })) },
        { id: 'basic-operations', skills: [{ id: 'operations-fraction', live: 10 }] },
        { id: 'word-problems', skills: [{ id: 'problems-percent', live: 10 }] },
        { id: 'number-sequence', skills: [{ id: 'sequence-changing', live: 10 }] },
        { id: 'data-interpretation', skills: [{ id: 'data-percent', live: 10 }] },
        { id: 'sentence-completion', skills: [{ id: 'completion-transition', live: 10 }] },
        { id: 'sentence-structure', skills: [{ id: 'structure-modifier', live: 10 }] },
        { id: 'paragraph-organization', skills: [{ id: 'organize-order', live: 10 }] },
        { id: 'word-meaning', skills: ['meaning-context', 'meaning-roots', 'meaning-connotation', 'meaning-antonym'].map((id) => ({ id, live: 10 })) },
        { id: 'error-recognition', skills: [{ id: 'error-agreement', live: 10 }] },
        { id: 'reading-comprehension', skills: [{ id: 'reading-inference', live: 10 }] },
        { id: 'constitution', skills: [{ id: 'constitution-president', live: 10 }] },
        { id: 'ra-6713', skills: [{ id: 'ethics-gifts', live: 10 }] },
        { id: 'human-rights', skills: ['rights-concepts', 'rights-civil'].map((id) => ({ id, live: 10 })) },
        { id: 'environment', skills: [{ id: 'environment-waste', live: 10 }] },
        { id: 'word-analogy', skills: ['analogy-worker', 'analogy-cause', 'analogy-degree'].map((id) => ({ id, live: 10 })) },
      ],
    },
  };
  for (const [path, json] of Object.entries(replies)) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.route('**/api/lessons', (route) =>
    route.fulfill({ json: { lessons: server.place ? [{ slug: lesson, ...server.place }] : [] } }),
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
async function open(page: Page, title: string, at = address) {
  await page.goto(at);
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

/** The reply, and the button that goes on if there is one, are on the screen without a scroll of hers. */
async function sorterReplyIsSeen(page: Page) {
  const { top, bottom, height } = await page.locator('app-sorter .after').evaluate((after) => {
    const { top, bottom } = after.getBoundingClientRect();
    return { top, bottom, height: innerHeight };
  });
  expect(top).toBeGreaterThanOrEqual(0);
  expect(bottom).toBeLessThanOrEqual(height);
}

const argument = (page: Page) => page.locator('app-argument');
const [stands, falls] = ['Yes, it stands', 'No, it falls'] as const;
/** The right answer to each idea of "Take it away and see", by step. */
const ideas: Record<number, (typeof stands | typeof falls)[]> = {
  1: [stands, falls, stands], 3: [stands, stands, falls], 6: [falls, stands],
};
/** The same, for the one such step of "Must it be true?". */
const leaning = [stands, falls];

/** Judges every idea of an `argument` step by tap. With `check`, also wrongly first: it runs before and after each answer. */
async function judgeByTap(page: Page, right: readonly string[], check?: (moment: 'false' | 'reply') => Promise<void>) {
  for (const [index, name] of right.entries()) {
    await expect(page.getByText(`Idea ${index + 1} of ${right.length}`)).toBeVisible();
    await look(page);
    await button(page, 'Make it false').tap();
    await expect(argument(page).locator('.card')).toContainText('Made false:');
    await check?.('false');
    await look(page);
    if (check) {
      const wrong = name === stands ? falls : stands;
      await button(page, wrong).tap();
      await expect(argument(page).getByRole('status')).toContainText(`✗ Not “${wrong}”.`);
      await check('reply');
      await look(page);
    }
    await button(page, name).tap();
    await expect(argument(page).getByRole('status')).toContainText(`✓ ${name}.`);
    await expect(argument(page).locator('.outcome')).toHaveText(name === stands ? 'It stands' : 'It falls');
    await check?.('reply');
    await look(page);
    if (index < right.length - 1) await button(page, 'Next idea').tap();
  }
}
/** Where the parts of an `argument` step are. `all`: from the conclusion to the answers, `after`: the reply and its button. */
const parts = (page: Page) =>
  argument(page).evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [conclusion, card, answers, after] = [box('.conclusion'), box('.card'), box('.answers'), box('.after')];
    return {
      height: innerHeight,
      all: Math.max(conclusion.bottom, answers.bottom) - Math.min(conclusion.top, answers.top),
      isBeside: conclusion.right <= card.left,
      after: { top: after.top, bottom: after.bottom },
    };
  });
async function afterIsSeen(page: Page) {
  const { after, height } = await parts(page);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.bottom).toBeLessThanOrEqual(height);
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
    await open(page, 'Step 1 of 7');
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
      await sorterReplyIsSeen(page);
      await expect(card(page)).toBeVisible();
      await (await drag(page, await middle(page, bucket(page, target)))).letGo();
      await expect(reply(page)).toContainText(`✓ ${buckets[target]}.`);
      await expect(card(page)).toHaveCount(0);
      await expect(bucket(page, target).locator('li')).toHaveCount(1);
      await sorterReplyIsSeen(page);
      await look(page);
      await button(page, index < 2 ? 'Next conclusion' : 'Continue').tap();
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
  });

test('the sorter works by keyboard alone', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 }); // on its side, where the reply is below the buckets and the screen
  await stub(page);
  await open(page, 'Step 1 of 7');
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
      await sorterReplyIsSeen(page);
      await tabTo(buckets[target]!);
    }
    await page.keyboard.press('Enter');
    await expect(reply(page)).toContainText('✓');
    await sorterReplyIsSeen(page);
    await tabTo(index < 2 ? 'Next conclusion' : 'Continue');
    await page.keyboard.press('Enter');
  }
  await expect(heading(page)).toHaveText('Step 2 of 7');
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
  await open(page, 'Step 1 of 7');
  await returnsTo('Step 1 of 7');
  await sortByTap(page, 1);
  await button(page, 'Continue').tap();
  await returnsTo('Step 2 of 7');

  // No connection: she goes on, and the refresh sends the place once there is one again.
  server.offline = true;
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await expect.poll(() => server.saves.length).toBeGreaterThan(1);
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(server.place).toEqual({ step: 1, completed: false });
  server.offline = false;
  await returnsTo('Step 3 of 7');
  expect(server.place).toEqual({ step: 2, completed: false });
  await sortByTap(page, 3);

  // The page closes before the save has left.
  await button(page, 'Continue').evaluate((b: HTMLButtonElement) => {
    b.click();
    location.reload();
  });
  await returnsTo('Step 4 of 7');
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
  await returnsTo('Step 6 of 7');
  await judgeByTap(page, leaning);
  await button(page, 'Continue').tap();
  await returnsTo('Step 7 of 7');

  // The last save fails, and a refresh sends it.
  server.offline = true;
  await button(page, 'Finish lesson').tap();
  await expect(button(page, 'Try again')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Check your connection');
  server.offline = false;
  await page.goto('/lessons');
  await expect(listed(page)).toContainText('✓ Done');
  expect(server.place).toEqual({ step: 0, completed: true });
});

async function doubleTap(page: Page, name: string, gap: number) {
  await button(page, name).scrollIntoViewIfNeeded();
  const { x, y } = await middle(page, button(page, name));
  await look(page);
  const first = page.touchscreen.tap(x, y);
  await page.waitForTimeout(gap);
  await Promise.all([first, page.touchscreen.tap(x, y)]);
  await look(page);
}

test('a double tap on "Continue" moves one step, and one on "Finish lesson" finishes once', async ({ page }) => {
  const server = await stub(page);
  for (const gap of [60, 120, 200, 300]) {
    server.place = { step: 1, completed: false };
    await open(page, 'Step 2 of 7');
    await doubleTap(page, 'Continue', gap);
    await expect(heading(page), `${gap} ms`).toHaveText('Step 3 of 7');
    await expect(reply(page), `${gap} ms`).toHaveText('');
  }
  server.place = { step: 6, completed: false };
  await open(page, 'Step 7 of 7');
  server.saves.length = 0;
  await doubleTap(page, 'Finish lesson', 60);
  await expect(heading(page)).toHaveText('Lesson finished');
  await expect(heading(page)).toBeFocused();
  expect(server.saves).toEqual([{ step: 0, completed: true }]);
});

test('a double tap on "Make it false" gives no answer, and one on a right answer does not go on', async ({ page }) => {
  await stub(page, 0, 'take-it-away');
  for (const gap of [60, 120, 200, 300]) {
    await open(page, 'Step 1 of 7', second);
    await doubleTap(page, 'Make it false', gap);
    await expect(argument(page).locator('.card'), `${gap} ms`).toContainText('Made false:');
    await expect(argument(page).getByRole('status'), `${gap} ms`).toHaveText('');
    await doubleTap(page, stands, gap);
    await expect(argument(page).getByRole('status'), `${gap} ms`).toContainText('✓');
    await expect(page.getByText('Idea 1 of 3'), `${gap} ms`).toBeVisible();
    await expect(button(page, 'Next idea'), `${gap} ms`).toBeVisible();
  }
});

test('"Take it away and see" can be finished by tap, and each reply is on the screen', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await stub(page, 0, 'take-it-away');
  server.place = null;
  const check = async (moment: 'false' | 'reply') => {
    const { all, height } = await parts(page);
    expect(all).toBeLessThanOrEqual(height);
    expect(await pageFits(page)).toBe(true);
    if (moment === 'reply') await afterIsSeen(page);
  };
  await open(page, 'Step 1 of 7', second);
  await judgeByTap(page, ideas[1]!, check);
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 2 of 7');
  await look(page);
  await button(page, 'Continue').tap();

  await expect(heading(page)).toHaveText('Step 3 of 7');
  await look(page);
  await button(page, 'Make it false').tap();
  await look(page);
  await button(page, stands).tap();
  await look(page);
  await button(page, 'Next idea').tap();
  await expect(page.getByText('Idea 2 of 3')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await judgeByTap(page, ideas[3]!, check);
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 4 of 7');
  await look(page);
  await button(page, 'Continue').tap();
  for (const number of [1, 2, 3]) {
    await expect(heading(page)).toHaveText(`Question ${number} of 3`);
    await look(page);
    await options(page).first().tap();
    await look(page);
    await button(page, number < 3 ? 'Next question' : 'See results').tap();
  }
  await expect(heading(page)).toHaveText('You got 3 of 3');
  await look(page);
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 6 of 7');
  await judgeByTap(page, ideas[6]!, check);
  await button(page, 'Continue').tap();
  await expect(heading(page)).toHaveText('Step 7 of 7');
  await look(page);
  await button(page, 'Finish lesson').tap();
  await expect(heading(page)).toHaveText('Lesson finished');
  expect(server.place).toEqual({ step: 0, completed: true });
});

test('an argument works by keyboard alone on a phone on its side, and fits with text at 200%', async ({ page }) => {
  const server = await stub(page, 0, 'take-it-away');
  await page.setViewportSize({ width: 844, height: 390 });
  const tabTo = async (name: string) => {
    for (let i = 0; i < 8 && !(await button(page, name).evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(button(page, name)).toBeFocused();
  };
  const theCard = argument(page).locator('.card');
  /** One idea after another. A wrong answer comes first where the right one is the second button. */
  const judge = async (check: () => Promise<void>) => {
    for (const [index, name] of ideas[1]!.entries()) {
      if (index > 0) await expect(theCard).toBeFocused();
      await tabTo('Make it false');
      await page.keyboard.press('Enter');
      await expect(theCard).toBeFocused();
      if (name === falls) {
        await tabTo(stands);
        await page.keyboard.press('Space');
        await expect(argument(page).getByRole('status')).toContainText('✗ Not');
        await expect(button(page, stands)).toBeFocused();
        await check();
      }
      await tabTo(name);
      await page.keyboard.press('Enter');
      await expect(argument(page).getByRole('status')).toContainText('✓');
      await expect(button(page, name)).toBeFocused();
      await check();
      await tabTo(index < 2 ? 'Next idea' : 'Continue');
      await page.keyboard.press('Enter');
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
    await expect(heading(page)).toBeFocused();
  };
  await open(page, 'Step 1 of 7', second);
  await judge(async () => {
    const { all, height, isBeside } = await parts(page);
    expect(isBeside).toBe(true);
    expect(all).toBeLessThanOrEqual(height);
    expect(await pageFits(page)).toBe(true);
    await afterIsSeen(page);
  });

  await saved(page);
  server.place = null;
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Step 1 of 7', second);
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  await judge(async () => {
    expect(await pageFits(page)).toBe(true);
    const cut = await argument(page).evaluate((root) =>
      [...root.querySelectorAll('p, h2, button, div')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
    expect(cut).toEqual([]);
    const { after, height } = await parts(page);
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.top).toBeLessThan(height - 48); // its first line
  });
});

const relation = (page: Page) => page.locator('app-relation');
const relationReply = (page: Page) => relation(page).getByRole('status');
const [fits, doesNotFit] = ['It fits', 'It does not fit'] as const;
/** Each `relation` step of "Which way does it run?": a wrong sentence, the exact one, and the right answer to each pair. */
const links: Record<number, { wrong: string; exact: string; pairs: (typeof fits | typeof doesNotFit)[] }> = {
  1: { wrong: 'A puddle can cause a leak.', exact: 'A leak can cause a puddle.', pairs: [doesNotFit, doesNotFit, fits] },
  4: { wrong: 'Funny means the same as hilarious.', exact: 'Funny is a milder word than hilarious.', pairs: [fits, doesNotFit, doesNotFit] },
  7: { wrong: 'A spill can leave a stain.', exact: 'A stain can be the result of a spill.', pairs: [doesNotFit, fits, doesNotFit] },
};

/** Where the parts of a `relation` step are. `all`: what she compares and chooses from, `after`: the reply and its button. */
const relationParts = (page: Page) =>
  relation(page).evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    // In part 2 her sentence, the card and both answers. Before that the pair and its sentences.
    const given = box(root.querySelector('.card') ? '.panel h2 ~ h2' : '.panel .pair');
    const [answers, after] = [box('.answers'), box('.after')];
    const choices = root.querySelector('.card') ? box('.card') : answers;
    return {
      height: innerHeight,
      all: Math.max(box('.panel').bottom, answers.bottom) - Math.min(given.top, choices.top),
      isBeside: box('.panel').right <= choices.left,
      after: { top: after.top, bottom: after.bottom },
    };
  });
async function relationFits(page: Page) {
  const { all, after, height } = await relationParts(page);
  expect(all).toBeLessThanOrEqual(height);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.bottom).toBeLessThanOrEqual(height);
  expect(await pageFits(page)).toBe(true);
}

test('"Which way does it run?" can be finished by tap, each reply is on the screen, and a double tap gives no answer', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await stub(page, 0, 'which-way');
  server.place = null;
  /** Taps a wrong choice, then the right one. Each reply must be on the screen. */
  const choose = async (wrong: string, right: string) => {
    for (const [name, mark] of [[wrong, '✗'], [right, '✓']] as const) {
      await look(page);
      await button(page, name).tap();
      await expect(relationReply(page)).toContainText(mark);
      await relationFits(page);
    }
  };
  const solve = async (step: number, doubled = false) => {
    const { wrong, exact, pairs } = links[step]!;
    /** A double tap must do no more than a tap. */
    const goOn = async (name: string, gap: number) => {
      if (doubled) return doubleTap(page, name, gap);
      await look(page);
      await button(page, name).tap();
    };
    await choose(wrong, exact);
    await goOn('Test the pairs', 60);
    for (const [index, answer] of pairs.entries()) {
      await expect(page.getByText(`Pair ${index + 1} of 3`)).toBeVisible();
      await expect(relationReply(page)).toHaveText('');
      await choose(answer === fits ? doesNotFit : fits, answer);
      if (index < 2) await goOn('Next pair', index ? 300 : 120);
    }
    await look(page);
    await button(page, 'Continue').tap();
  };
  const passRule = async (title: string) => {
    await expect(heading(page)).toHaveText(title);
    await look(page);
    await button(page, 'Continue').tap();
  };
  const practise = async () => {
    for (const number of [1, 2, 3]) {
      await expect(heading(page)).toHaveText(`Question ${number} of 3`);
      await look(page);
      await options(page).first().tap();
      await look(page);
      await button(page, number < 3 ? 'Next question' : 'See results').tap();
    }
    await passRule('You got 3 of 3');
  };

  await open(page, 'Step 1 of 8', '/lessons/which-way');
  await solve(1, true);
  await passRule('Step 2 of 8');
  await practise();

  await expect(heading(page)).toHaveText('Step 4 of 8');
  await look(page);
  await button(page, links[4]!.exact).tap();
  await look(page);
  await button(page, 'Test the pairs').tap();
  await expect(page.getByText('Pair 1 of 3')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Step 4 of 8');
  await solve(4);
  await passRule('Step 5 of 8');
  await practise();
  await expect(heading(page)).toHaveText('Step 7 of 8');
  await solve(7);
  await expect(heading(page)).toHaveText('Step 8 of 8');
  await look(page);
  await button(page, 'Finish lesson').tap();
  await expect(heading(page)).toHaveText('Lesson finished');
  expect(server.place).toEqual({ step: 0, completed: true });
});

test('a relation works by keyboard alone on a phone on its side, and fits with text at 200%', async ({ page }) => {
  const server = await stub(page, 0, 'exact-sentence');
  await page.setViewportSize({ width: 844, height: 390 });
  const theCard = relation(page).locator('.card');
  /** Reaches it with Tab and presses it. An answer keeps the focus. */
  const press = async (name: string, mark?: '✓' | '✗') => {
    for (let i = 0; i < 8 && !(await button(page, name).evaluate((b) => b === document.activeElement)); i++)
      await page.keyboard.press('Tab');
    await expect(button(page, name)).toBeFocused();
    await page.keyboard.press(mark === '✗' ? 'Space' : 'Enter');
    if (!mark) return;
    await expect(relationReply(page)).toContainText(mark);
    await expect(button(page, name)).toBeFocused();
  };
  const solve = async (check: () => Promise<void>) => {
    await press('A baker uses flour.', '✗');
    await check();
    await press('A baker makes things out of flour.', '✓');
    await check();
    await press('Test the pairs');
    for (const [index, answer] of [doesNotFit, fits, doesNotFit].entries()) {
      await expect(page.getByText(`Pair ${index + 1} of 3`)).toBeVisible();
      await expect(theCard).toBeFocused();
      if (answer === doesNotFit) {
        await press(fits, '✗');
        await check();
      }
      await press(answer, '✓');
      await check();
      await press(index < 2 ? 'Next pair' : 'Continue');
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
    await expect(heading(page)).toBeFocused();
  };
  await open(page, 'Step 1 of 7', '/lessons/exact-sentence');
  await solve(async () => {
    expect((await relationParts(page)).isBeside).toBe(true);
    await relationFits(page);
  });

  await saved(page);
  server.place = null;
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Step 1 of 7', '/lessons/exact-sentence');
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  await solve(async () => {
    expect(await pageFits(page)).toBe(true);
    const cut = await relation(page).evaluate((root) =>
      [...root.querySelectorAll('p, h2, button, div')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
    expect(cut).toEqual([]);
    const { after, height } = await relationParts(page);
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.top).toBeLessThan(height - 48); // its first line
  });
});

const venn = (page: Page) => page.locator('app-venn');
const vennReply = (page: Page) => venn(page).getByRole('status');
const place = (page: Page, number: number) => page.getByRole('button', { name: `Place ${number}:` });
const [mustBe, couldBe] = ['Must be true', 'Could be false'] as const;
/** Each puzzle of "Draw it before you trust it": a wrong place, those that fit, and the right answer to each conclusion. */
const drawings: Record<number, { wrong: number; fitting: number[]; answers: (typeof mustBe | typeof couldBe)[] }> = {
  1: { wrong: 1, fitting: [2, 3], answers: [couldBe, couldBe, mustBe] },
  3: { wrong: 4, fitting: [2], answers: [mustBe, couldBe, couldBe] },
  6: { wrong: 3, fitting: [4], answers: [couldBe, mustBe, couldBe] },
};

/** Where the parts of a `venn` step are. `all`: the drawing with the card and its answers, `after`: the reply and its button. */
const vennParts = (page: Page) =>
  venn(page).evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [drawing, after] = [box('.drawing'), box('.after')];
    const testing = !!root.querySelector('.card');
    const [card, answers] = testing ? [box('.card'), box('.answers')] : [drawing, drawing];
    return {
      height: innerHeight,
      testing,
      all: Math.max(drawing.bottom, answers.bottom) - Math.min(drawing.top, card.top),
      isBeside: drawing.right <= after.left,
      drawing: { top: drawing.top, bottom: drawing.bottom },
      after: { top: after.top, bottom: after.bottom },
    };
  });
/** What she needs is on the screen after a reply, without a scroll of hers. */
async function vennFits(page: Page) {
  const { all, after, drawing, height, isBeside, testing } = await vennParts(page);
  expect(all).toBeLessThanOrEqual(height);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.bottom).toBeLessThanOrEqual(height);
  if (!testing && !isBeside) expect(drawing.top).toBeGreaterThanOrEqual(0);
  expect(await pageFits(page)).toBe(true);
}
/** Places that are too small or touch, and names that are too small or touch a line or a place. */
const drawingFaults = (page: Page) =>
  venn(page).evaluate((root) => {
    const faults: string[] = [];
    const svg = root.querySelector('svg')!;
    const scale = svg.getBoundingClientRect().width / 320;
    const places = [...root.querySelectorAll('.place')].map((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      if (Math.min(width, height) < 44) faults.push(`place ${element.textContent}: ${width} x ${height}`);
      if (parseFloat(getComputedStyle(element).fontSize) < 16) faults.push(`number ${element.textContent}`);
      return { x: left + width / 2, y: top + height / 2, radius: width / 2 };
    });
    for (const [i, a] of places.entries())
      for (const b of places.slice(i + 1)) if (Math.hypot(a.x - b.x, a.y - b.y) < a.radius + b.radius) faults.push('two places touch');
    const lines = [...svg.querySelectorAll('ellipse')].flatMap((line) =>
      Array.from({ length: 720 }, (_, i) => line.getPointAtLength((line.getTotalLength() * i) / 720).matrixTransform(line.getScreenCTM()!)),
    );
    for (const name of svg.querySelectorAll('text')) {
      if (18 * scale < 16) faults.push(`${name.textContent} is small`);
      const { left, right } = name.getBoundingClientRect();
      const baseline = svg.getBoundingClientRect().top + Number(name.getAttribute('y')) * scale;
      // From the top of a capital to the end of a "y".
      const away = ({ x, y }: { x: number; y: number }) =>
        Math.hypot(Math.max(left - x, 0, x - right), Math.max(baseline - 14 * scale - y, 0, y - baseline - 4 * scale));
      if (lines.some((point) => away(point) < 1.25 * scale)) faults.push(`${name.textContent} crosses a line`);
      if (places.some((p) => away(p) < p.radius)) faults.push(`${name.textContent} crosses a place`);
      if (left < 0 || right > innerWidth) faults.push(`${name.textContent} is cut`);
    }
    return faults;
  });

test('"Draw it before you trust it" can be finished by tap, each reply is on the screen, and a double tap gives no answer', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await stub(page, 0, 'draw-it');
  server.place = null;
  const solve = async (step: number, doubled = false) => {
    const { wrong, fitting, answers } = drawings[step]!;
    /** A double tap must do no more than a tap. */
    const goOn = async (name: string, gap: number) => {
      if (doubled) return doubleTap(page, name, gap);
      await look(page);
      await button(page, name).tap();
    };
    expect(await drawingFaults(page)).toEqual([]);
    for (const number of [wrong, ...fitting]) {
      await look(page);
      await place(page, number).tap();
      await expect(vennReply(page)).toContainText(`${number === wrong ? '✗' : '✓'} Place ${number}`);
      await vennFits(page);
    }
    await goOn('Test the conclusions', 60);
    for (const [index, answer] of answers.entries()) {
      await expect(page.getByText(`Conclusion ${index + 1} of 3`)).toBeVisible();
      await expect(vennReply(page)).toHaveText('');
      for (const [name, mark] of [[answer === mustBe ? couldBe : mustBe, '✗'], [answer, '✓']] as const) {
        await look(page);
        if (doubled && mark === '✓') await doubleTap(page, name, 120);
        else await button(page, name).tap();
        await expect(vennReply(page)).toContainText(mark);
        await vennFits(page);
      }
      if (index < 2) await goOn('Next conclusion', index ? 300 : 200);
    }
    await look(page);
    await button(page, 'Continue').tap();
  };
  const passRule = async (title: string) => {
    await expect(heading(page)).toHaveText(title);
    await look(page);
    await button(page, 'Continue').tap();
  };

  await open(page, 'Step 1 of 7', '/lessons/draw-it');
  await solve(1, true);
  await passRule('Step 2 of 7');
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await look(page);
  await place(page, 2).tap();
  await look(page);
  await button(page, 'Test the conclusions').tap();
  await expect(page.getByText('Conclusion 1 of 3')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await solve(3);
  await passRule('Step 4 of 7');
  for (const number of [1, 2, 3]) {
    await expect(heading(page)).toHaveText(`Question ${number} of 3`);
    await look(page);
    await options(page).first().tap();
    await look(page);
    await button(page, number < 3 ? 'Next question' : 'See results').tap();
  }
  await passRule('You got 3 of 3');
  await expect(heading(page)).toHaveText('Step 6 of 7');
  await solve(6);
  await expect(heading(page)).toHaveText('Step 7 of 7');
  await look(page);
  await button(page, 'Finish lesson').tap();
  await expect(heading(page)).toHaveText('Lesson finished');
  expect(server.place).toEqual({ step: 0, completed: true });
});

test('a drawing works by keyboard alone on a phone on its side, and fits with text at 200%', async ({ page }) => {
  const server = await stub(page, 0, 'draw-it');
  await page.setViewportSize({ width: 844, height: 390 });
  const focusIsOn = (what: ReturnType<typeof button>) => what.evaluate((e) => e === document.activeElement);
  /** Reaches it with Tab and presses it. A place or an answer keeps the focus. */
  const press = async (what: ReturnType<typeof button>, mark?: '✓' | '✗') => {
    for (let i = 0; i < 12 && !(await focusIsOn(what)); i++) await page.keyboard.press('Tab');
    await expect(what).toBeFocused();
    await page.keyboard.press(mark === '✗' ? 'Space' : 'Enter');
    if (!mark) return;
    await expect(vennReply(page)).toContainText(mark);
    await expect(what).toBeFocused();
  };
  const solve = async (check: () => Promise<void>) => {
    expect(await drawingFaults(page)).toEqual([]);
    await press(place(page, 1), '✗');
    await check();
    for (const number of [2, 3]) {
      await page.keyboard.press('Tab'); // the places follow each other
      await press(place(page, number), '✓');
      await check();
    }
    await press(button(page, 'Test the conclusions'));
    for (const [index, answer] of drawings[1]!.answers.entries()) {
      await expect(page.getByText(`Conclusion ${index + 1} of 3`)).toBeVisible();
      await expect(venn(page).locator('.card')).toBeFocused();
      if (answer === couldBe) {
        await press(button(page, mustBe), '✗');
        await check();
      }
      await press(button(page, answer), '✓');
      await check();
      await press(button(page, index < 2 ? 'Next conclusion' : 'Continue'));
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
    await expect(heading(page)).toBeFocused();
  };
  await open(page, 'Step 1 of 7', '/lessons/draw-it');
  await solve(async () => {
    expect((await vennParts(page)).isBeside).toBe(true);
    await vennFits(page);
  });

  await saved(page);
  server.place = null;
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Step 1 of 7', '/lessons/draw-it');
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  await solve(async () => {
    expect(await pageFits(page)).toBe(true);
    const cut = await venn(page).evaluate((root) =>
      [...root.querySelectorAll('p, h2, button, div')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
    expect(cut).toEqual([]);
    const { after, height } = await vennParts(page);
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.top).toBeLessThan(height - 48); // its first line
  });
});

const switchStep = (page: Page) => page.locator('app-switch');
const switchReply = (page: Page) => switchStep(page).getByRole('status');
const cannotTell = 'Can’t tell';
/** Each puzzle of "Which way does “if” point?": the four flips that make every case, and a wrong and the right answer to each sighting. */
const rules: Record<number, { flips: string[]; answers: [string, string][] }> = {
  1: {
    flips: ['Siren: off', 'Gate: open', 'Siren: on', 'Gate: closed'],
    answers: [[cannotTell, 'Gate: closed'], ['Siren: on', cannotTell], ['Siren: on', 'Siren: off'], ['Gate: open', cannotTell]],
  },
  3: {
    flips: ['Tank: not empty', 'Lamp: not red', 'Tank: empty', 'Lamp: red'],
    answers: [['Tank: empty', cannotTell], ['Tank: empty', 'Tank: not empty'], ['Lamp: not red', cannotTell]],
  },
  6: {
    flips: ['Locker: no', 'Deposit: not paid', 'Locker: yes', 'Deposit: paid'],
    answers: [['Locker: yes', cannotTell], ['Deposit: not paid', 'Deposit: paid'], [cannotTell, 'Locker: no']],
  },
};

/** Where the parts of a `switch` step are. `all`: the table with the card and its answers, or with the switches. */
const switchParts = (page: Page) =>
  switchStep(page).evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [table, answers, after] = [box('table'), box('.answers'), box('.after')];
    const testing = !!root.querySelector('.card');
    return {
      height: innerHeight,
      testing,
      all: Math.max(table.bottom, answers.bottom) - Math.min(table.top, testing ? box('.card').top : answers.top),
      isBeside: table.right <= after.left,
      top: Math.min(table.top, answers.top),
      after: { top: after.top, bottom: after.bottom },
    };
  });
/** What she needs is on the screen after a reply, without a scroll of hers. */
async function switchFits(page: Page) {
  const { after, all, height, testing, top } = await switchParts(page);
  expect(all).toBeLessThanOrEqual(height);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.bottom).toBeLessThanOrEqual(height);
  if (!testing) expect(top).toBeGreaterThanOrEqual(0); // the table and both switches
  expect(await pageFits(page)).toBe(true);
}

test('"Which way does “if” point?" can be finished by tap, each reply is on the screen, and a double tap gives no answer', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await stub(page, 0, 'if-then');
  server.place = null;
  const flipAll = async (step: number, check?: () => Promise<void>) => {
    for (const [index, name] of rules[step]!.flips.entries()) {
      await look(page);
      await button(page, name).tap();
      await expect(page.getByText(`${index + 1} of 4 cases tried`)).toBeVisible();
      await expect(switchReply(page)).toContainText(index === 0 ? '✗ Forbidden.' : '✓ Allowed.');
      await check?.();
    }
  };
  const solve = async (step: number, doubled = false) => {
    const { answers } = rules[step]!;
    /** A double tap must do no more than a tap. */
    const goOn = async (name: string, gap: number) => {
      if (doubled) return doubleTap(page, name, gap);
      await look(page);
      await button(page, name).tap();
    };
    await flipAll(step, () => switchFits(page));
    await goOn('Test the rule', 60);
    for (const [index, [wrong, right]] of answers.entries()) {
      await expect(page.getByText(`Sighting ${index + 1} of ${answers.length}`)).toBeVisible();
      await expect(switchReply(page)).toHaveText('');
      for (const [name, mark] of [[wrong, '✗'], [right, '✓']] as const) {
        await look(page);
        if (doubled && mark === '✓') await doubleTap(page, name, 120);
        else await button(page, name).tap();
        await expect(switchReply(page)).toContainText(mark);
        await switchFits(page);
      }
      if (index < answers.length - 1) await goOn('Next sighting', [120, 200, 300][index]!);
    }
    await look(page);
    await button(page, 'Continue').tap();
  };
  const passRule = async (title: string) => {
    await expect(heading(page)).toHaveText(title);
    await look(page);
    await button(page, 'Continue').tap();
  };

  await open(page, 'Step 1 of 7', '/lessons/if-then');
  await solve(1, true);
  await passRule('Step 2 of 7');
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await flipAll(3);
  await look(page);
  await button(page, 'Test the rule').tap();
  await expect(page.getByText('Sighting 1 of 3')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await expect(page.getByText('0 of 4 cases tried')).toBeVisible();
  await solve(3);
  await passRule('Step 4 of 7');
  for (const number of [1, 2, 3]) {
    await expect(heading(page)).toHaveText(`Question ${number} of 3`);
    await look(page);
    await options(page).first().tap();
    await look(page);
    await button(page, number < 3 ? 'Next question' : 'See results').tap();
  }
  await passRule('You got 3 of 3');
  await expect(heading(page)).toHaveText('Step 6 of 7');
  await solve(6);
  await expect(heading(page)).toHaveText('Step 7 of 7');
  await look(page);
  await button(page, 'Finish lesson').tap();
  await expect(heading(page)).toHaveText('Lesson finished');
  expect(server.place).toEqual({ step: 0, completed: true });
});

test('the switches work by keyboard alone on a phone on its side, and fit with text at 200%', async ({ page }) => {
  const server = await stub(page, 0, 'if-then');
  await page.setViewportSize({ width: 844, height: 390 });
  const focusIsOn = (what: ReturnType<typeof button>) => what.evaluate((e) => e === document.activeElement);
  /** Reaches it with Tab, or back with Shift and Tab, and presses it. */
  const press = async (name: string, key: 'Enter' | 'Space' = 'Enter', tab = 'Tab') => {
    for (let i = 0; i < 12 && !(await focusIsOn(button(page, name))); i++) await page.keyboard.press(tab);
    await expect(button(page, name)).toBeFocused();
    await page.keyboard.press(key);
  };
  const solve = async (check: () => Promise<void>) => {
    const { flips, answers } = rules[1]!;
    for (const [index, name] of flips.entries()) {
      await press(name, index % 2 ? 'Enter' : 'Space', index === 2 ? 'Shift+Tab' : 'Tab');
      await expect(switchReply(page)).toContainText(index === 0 ? '✗' : '✓');
      await expect(switchStep(page).locator('.switch').nth(index % 2)).toBeFocused();
      await check();
    }
    await press('Test the rule');
    for (const [index, [wrong, right]] of answers.entries()) {
      await expect(page.getByText(`Sighting ${index + 1} of 4`)).toBeVisible();
      await expect(switchStep(page).locator('.card')).toBeFocused();
      if (index === 1) {
        await press(wrong, 'Space');
        await expect(switchReply(page)).toContainText('✗');
        await expect(button(page, wrong)).toBeFocused();
        await check();
      }
      await press(right);
      await expect(switchReply(page)).toContainText('✓');
      await expect(button(page, right)).toBeFocused();
      await check();
      await press(index < 3 ? 'Next sighting' : 'Continue');
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
    await expect(heading(page)).toBeFocused();
  };
  await open(page, 'Step 1 of 7', '/lessons/if-then');
  await solve(async () => {
    expect((await switchParts(page)).isBeside).toBe(true);
    await switchFits(page);
  });

  await saved(page);
  server.place = null;
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Step 1 of 7', '/lessons/if-then');
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  await solve(async () => {
    expect(await pageFits(page)).toBe(true);
    const cut = await switchStep(page).evaluate((root) =>
      [...root.querySelectorAll('p, h2, button, div:not(.table), table, th, td')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent),
    );
    expect(cut).toEqual([]);
    expect(await brokenCells(page)).toEqual([]);
    const { after, height } = await switchParts(page);
    expect(after.top).toBeGreaterThanOrEqual(0);
    expect(after.top).toBeLessThan(height - 48); // its first line
  });
  await saved(page);
  server.place = null;
  await open(page, 'Step 1 of 7', '/lessons/if-then');
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  for (const cell of await switchStep(page).locator('th, td').all()) {
    await cell.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
    const isSeen = await cell.evaluate((e) => {
      const [own, around] = [e.getBoundingClientRect(), e.closest('.table')!.getBoundingClientRect()];
      return own.left >= around.left - 1 && own.right <= around.right + 1 && own.top >= 0 && own.bottom <= innerHeight;
    });
    expect(isSeen, (await cell.textContent())!).toBe(true);
  }
});

/** The cells of the switches' table that hold one word on more than one line. */
const brokenCells = (page: Page) =>
  switchStep(page).evaluate((root) =>
    [...root.querySelectorAll('th, td')].filter((cell) => {
      const range = document.createRange();
      range.selectNodeContents(cell);
      return !/\s/.test(cell.textContent!.trim()) && new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1;
    }).map((cell) => cell.textContent),
  );

/** A step with bars, with gaps, with an order or with a case: each has a panel beside its questions. */
const barsStep = (page: Page) => page.locator('app-bars, app-gaps, app-order, app-scenario');
const barsReply = (page: Page) => barsStep(page).getByRole('status');
/** The choices of each question, by step. The right one is the last here. */
const pieces: Record<number, string[][]> = {
  1: [['Yes', 'No'], ['4 pieces', '5 pieces', '6 pieces'], ['5/12', '5/6']],
  3: [['1 piece', '3 pieces', '2 pieces'], ['5/7', '2/3', '1/2']],
  6: [['8 pieces', '15 pieces'], ['3/5, by 1/2', 'They are equal', '2/3, by 1/15']],
};
const percents: Record<number, string[][]> = {
  1: [['₱775', '₱200', '₱600'], ['The ₱800 bar', 'The ₱600 bar'], ['₱440', '₱580', '₱480']],
  3: [['20%', '120%', '80%'], ['₱480', '₱420', '₱500']],
  6: [['₱250', '₱300'], ['₱200', '₱250', '₱150']],
};
const gaps: Record<number, string[][]> = {
  1: [['+8', '+16', '+10'], ['10', '32', '34']],
  3: [['−3', '−5', '−1'], ['27', '23', '25']],
};
/** The first step of each lesson with an order. */
const orders: Record<string, string[][]> = {
  'beside-its-word': [['The table', 'The man'], ['At the start', 'At the end', 'After “a table”']],
  'who-is-she': [
    ['Sentence 1', 'Sentence 3', 'Sentence 4', 'Sentence 2'], ['Sentence 3', 'Sentence 4', 'Sentence 1'], ['Sentence 3', 'Sentence 4'],
  ],
};
const jumps = [['20%', '200%', '100%'], ['130%', '23%', '30%'], ['The choir', 'The chess club']];
/** Where the parts of such a step are. `all`: the drawing with the card and its choices, `places`: of the given texts and the choices on the page. */
const barsParts = (page: Page) =>
  barsStep(page).evaluate((root) => {
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [drawing, card, answers, after] = [box('.panel'), box('.card'), box('.answers'), box('.after')];
    return {
      height: innerHeight,
      all: Math.max(drawing.bottom, answers.bottom) - Math.min(drawing.top, card.top),
      isBeside: drawing.right <= card.left,
      after: { top: after.top, bottom: after.bottom },
      // In the layout, because a button that was tapped is still moving back.
      places: [...root.querySelectorAll<HTMLElement>('.given, .fact, .answers button')].map((button) => {
        let [x, y] = [0, 0];
        for (let at: HTMLElement | null = button; at; at = at.offsetParent as HTMLElement | null) [x, y] = [x + at.offsetLeft, y + at.offsetTop];
        return [x, y, button.offsetWidth, button.offsetHeight].join(' ');
      }),
      cut: [...root.querySelectorAll('p, button, div')].filter((e) => !e.closest('.visually-hidden') && e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.textContent),
    };
  });
/** The drawing, the card and the choices fit one screen, and the reply is on it. */
async function barsFit(page: Page) {
  const { all, after, height, cut } = await barsParts(page);
  expect(all).toBeLessThanOrEqual(height);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.bottom).toBeLessThanOrEqual(height);
  expect(cut).toEqual([]);
  expect(await pageFits(page)).toBe(true);
}
/** With text at 200% the drawing and the choices need more than one screen, but the reply starts on it and nothing is cut. */
async function largeBarsFit(page: Page) {
  expect(await pageFits(page)).toBe(true);
  const { after, height, cut } = await barsParts(page);
  expect(cut).toEqual([]);
  expect(after.top).toBeGreaterThanOrEqual(0);
  expect(after.top).toBeLessThan(height - 48); // its first line
}
/** The texts in the drawing of the gaps that lie on each other. */
const overlaps = (page: Page) =>
  page.locator('app-gaps .drawing').evaluate((drawing) => {
    const texts = [...drawing.querySelectorAll('span, .number')].map((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      return { text: e.textContent, box: range.getBoundingClientRect() };
    });
    return texts.flatMap((a, i) => texts.slice(i + 1).filter(({ box }) =>
      box.left < a.box.right && a.box.left < box.right && box.top < a.box.bottom && a.box.top < box.bottom,
    ).map((b) => `${a.text} ${b.text}`));
  });
/** The gaps that don't stand in the middle between their two numbers. */
const misplaced = (page: Page) =>
  page.locator('app-gaps .drawing').evaluate((drawing) => {
    const middles = (selector: string) => [...drawing.querySelectorAll(selector)].map((e) => {
      const { left, right } = e.getBoundingClientRect();
      return (left + right) / 2;
    });
    const numbers = middles('.number');
    return middles('.size').flatMap((x, i) => (Math.abs(x - (numbers[i]! + numbers[i + 1]!) / 2) > 1 ? [i] : []));
  });
/** Taps every wrong choice of each question, then the right one. No choice moves. */
async function solveBars(page: Page, asks: string[][], doubled = false, check = barsFit) {
  for (const [index, choices] of asks.entries()) {
    await expect(page.getByText(`Part ${index + 1} of ${asks.length}`)).toBeVisible();
    await expect(barsReply(page)).toHaveText('');
    const { places } = await barsParts(page);
    for (const text of choices) {
      const right = text === choices.at(-1);
      await look(page);
      if (doubled && right) await doubleTap(page, text, [60, 200, 300][index]!);
      else await button(page, text).tap();
      await expect(barsReply(page)).toContainText(right ? `✓ ${text}.` : `✗ Not “${text}”.`);
      await check(page);
      expect((await barsParts(page)).places, text).toEqual(places);
    }
    if (index === asks.length - 1) break;
    if (doubled) await doubleTap(page, 'Next part', [60, 120][index]!);
    else {
      await look(page);
      await button(page, 'Next part').tap();
    }
  }
}

test('"Same-size pieces first" can be finished by tap, each reply is on the screen, and a double tap gives no answer', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 375, height: 667 });
  const server = await stub(page, 0, 'same-size-pieces');
  server.place = null;
  const passOn = async (title: string, name = 'Continue') => {
    await expect(heading(page)).toHaveText(title);
    await look(page);
    await button(page, name).tap();
  };
  await open(page, 'Step 1 of 7', '/lessons/same-size-pieces');
  await solveBars(page, pieces[1]!, true);
  await passOn('Step 1 of 7');
  await passOn('Step 2 of 7');
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await look(page);
  await button(page, '2 pieces').tap();
  await look(page);
  await button(page, 'Next part').tap();
  await expect(page.getByText('Part 2 of 2')).toBeVisible();
  await page.reload();
  await expect(heading(page)).toHaveText('Step 3 of 7');
  await solveBars(page, pieces[3]!);
  await passOn('Step 3 of 7');
  await passOn('Step 4 of 7');
  for (const number of [1, 2, 3]) {
    await expect(heading(page)).toHaveText(`Question ${number} of 3`);
    await look(page);
    await options(page).first().tap();
    await look(page);
    await button(page, number < 3 ? 'Next question' : 'See results').tap();
  }
  await passOn('You got 3 of 3');
  await expect(heading(page)).toHaveText('Step 6 of 7');
  await solveBars(page, pieces[6]!);
  await passOn('Step 6 of 7');
  await passOn('Step 7 of 7', 'Finish lesson');
  await expect(heading(page)).toHaveText('Lesson finished');
  expect(server.place).toEqual({ step: 0, completed: true });
});

for (const [width, height, colorScheme] of [[375, 667, 'dark'], [768, 1024, 'light'], [844, 390, 'light']] as const)
  test(`the bars of "Percent of what is left" fit, and each reply is on the screen, at ${width}px in ${colorScheme}`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    const server = await stub(page, 0, 'what-is-left');
    for (const step of [1, 3, 6]) {
      server.place = { step: step - 1, completed: false };
      await open(page, `Step ${step} of 7`, '/lessons/what-is-left');
      await solveBars(page, percents[step]!);
      expect((await barsParts(page)).isBeside).toBe(width >= 768);
      const { faint, small, faintBorders } = await measure(page, 'app-bars');
      expect({ faint, small, faintBorders }).toEqual({ faint: [], small: [], faintBorders: [] });
    }
  });

test('the bars work by keyboard alone on a phone on its side, and fit with text at 200%', async ({ page }) => {
  const server = await stub(page, 0, 'same-size-pieces');
  await page.setViewportSize({ width: 844, height: 390 });
  const press = async (name: string, key: 'Enter' | 'Space' = 'Enter') => {
    const isOn = () => button(page, name).evaluate((e) => e === document.activeElement);
    for (let i = 0; i < 12 && !(await isOn()); i++) await page.keyboard.press('Tab');
    await expect(button(page, name)).toBeFocused();
    await page.keyboard.press(key);
  };
  const solve = async (check: () => Promise<void>) => {
    const asks = pieces[1]!;
    for (const [index, choices] of asks.entries()) {
      if (index > 0) await expect(barsStep(page).locator('.card')).toBeFocused();
      for (const [name, key, mark] of [[choices[0]!, 'Space', '✗'], [choices.at(-1)!, 'Enter', '✓']] as const) {
        await press(name, key);
        await expect(barsReply(page)).toContainText(mark);
        await expect(button(page, name)).toBeFocused();
        await check();
      }
      await press(index < asks.length - 1 ? 'Next part' : 'Continue');
    }
    await expect(heading(page)).toHaveText('Step 2 of 7');
    await expect(heading(page)).toBeFocused();
  };
  await open(page, 'Step 1 of 7', '/lessons/same-size-pieces');
  await solve(async () => {
    expect((await barsParts(page)).isBeside).toBe(true);
    await barsFit(page);
  });

  await saved(page);
  server.place = null;
  await page.setViewportSize({ width: 375, height: 667 });
  await open(page, 'Step 1 of 7', '/lessons/same-size-pieces');
  await page.addStyleTag({ content: ':root { font-size: 200% !important }' });
  await solve(() => largeBarsFit(page));
});

for (const size of [100, 200])
  test(`the gaps and a drawing of four bars work by tap on a phone, with text at ${size}%`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 375, height: 667 });
    const fits = size === 100 ? barsFit : largeBarsFit;
    const show = async (lesson: string, step: number) => {
      await stub(page, step - 1, lesson); // the newest stub answers
      await open(page, `Step ${step} of 7`, `/lessons/${lesson}`);
      await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
    };
    for (const step of [1, 3]) {
      await show('look-at-gaps', step);
      await solveBars(page, gaps[step]!, false, async () => {
        await fits(page);
        expect(await overlaps(page)).toEqual([]);
        expect(await misplaced(page)).toEqual([]);
      });
      const { faint, small, faintBorders } = await measure(page, 'app-gaps');
      expect({ faint, small, faintBorders }).toEqual({ faint: [], small: [], faintBorders: [] });
    }
    await show('jump-or-percent', 1);
    await solveBars(page, jumps, false, fits);
  });

for (const [width, height, size] of [[375, 667, 100], [375, 667, 200], [844, 390, 100]] as const)
  test(`the sentences to put in order work by tap at ${width}px, with text at ${size}%`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const [lesson, asks] of Object.entries(orders)) {
      await stub(page, 0, lesson); // the newest stub answers
      await open(page, 'Step 1 of 7', `/lessons/${lesson}`);
      await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
      await solveBars(page, asks, false, size === 100 ? barsFit : largeBarsFit);
      expect((await barsParts(page)).isBeside).toBe(width >= 768);
      const { faint, small, faintBorders } = await measure(page, 'app-order');
      expect({ faint, small, faintBorders }).toEqual({ faint: [], small: [], faintBorders: [] });
    }
  });

/** The first case of two lessons. The right choice of each question is the last here. */
const cases: Record<string, string[][]> = {
  'martial-law': [['Yes', 'No'], ['No', 'Yes'], ['Yes', 'No']],
  'gift-or-favor': [['Yes', 'No'], ['Yes', 'No'], ['No', 'Yes']],
};
/** Where the facts and the card stand on the page, and how large each fact is. */
const factsAndCard = (page: Page) =>
  page.locator('app-scenario').evaluate((root) =>
    [...root.querySelectorAll('.fact, .card')].map((e) => {
      const { left, top, width, height } = e.getBoundingClientRect();
      const isFact = e.classList.contains('fact');
      return [left + scrollX, top + scrollY, width, ...(isFact ? [height] : [])].map(Math.round).join(' ');
    }),
  );

for (const [width, height, size] of [[375, 667, 100], [375, 667, 200], [844, 390, 100]] as const)
  test(`a case fits with its questions, and no fact moves when one changes, at ${width}px, with text at ${size}%`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const [lesson, asks] of Object.entries(cases)) {
      await stub(page, 2, lesson); // the newest stub answers
      await open(page, 'Step 3 of 8', `/lessons/${lesson}`);
      await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
      await expect(page.locator('app-scenario .fact')).toHaveCount(3);
      const first = await factsAndCard(page);
      await solveBars(page, asks, false, async () => {
        await (size === 100 ? barsFit : largeBarsFit)(page);
        expect(await factsAndCard(page)).toEqual(first);
      });
      await expect(page.locator('app-scenario .fact', { hasText: '(changed)' })).toHaveCount(1);
      expect((await barsParts(page)).isBeside).toBe(width >= 768);
      const { faint, small, faintBorders } = await measure(page, 'app-scenario');
      expect({ faint, small, faintBorders }).toEqual({ faint: [], small: [], faintBorders: [] });
    }
  });

/** The first step of each lesson with a text to tap in. The right choice of each question is the last here. */
const texts: Record<string, string[][]> = {
  'sentence-proves': [['The mayor’s', 'surprised the reporters.', 'only two words long,'], ['Angry', 'Short']],
  'real-subject': [['documents', 'morning.', 'list'], ['were sent', 'was sent']],
  'point-to-proof': [
    ['The bus should reach the city at noon.', 'In heavy fog, the driver slows down.', 'Passengers can buy snacks on board.', 'No sentence shows it'],
    ['The bus should reach the city at noon.', 'Passengers can buy snacks on board.', 'No sentence shows it', 'In heavy fog, the driver slows down.'],
  ],
};
/** Where the parts of such a step are. `boxes`: the card, the text, its places and the choices on the page. `words`: every word in the text. */
const textParts = (page: Page) =>
  page.locator('app-highlight').evaluate((root) => {
    const at = ({ left, top, width, height }: DOMRect, x: number, y: number) => [left - x, top - y, width, height].map((n) => Math.round(n)).join(' ');
    const box = (selector: string) => root.querySelector(selector)!.getBoundingClientRect();
    const [card, text, after] = [box('.card'), box('.panel'), box('.after')];
    const places = [...root.querySelectorAll('.place')].map((e) => e.getBoundingClientRect());
    const all = [card, text, ...places, ...[...root.querySelectorAll('.answers button')].map((e) => e.getBoundingClientRect())];
    const words: string[] = [];
    const walker = document.createTreeWalker(root.querySelector('.panel')!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      if (node.parentElement!.closest('.visually-hidden')) continue;
      for (const { index, 0: word } of node.data.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        words.push(`${word} ${at(range.getBoundingClientRect(), text.left, text.top)}`);
      }
    }
    return {
      all: Math.max(...all.map(({ bottom }) => bottom)) - Math.min(...all.map(({ top }) => top)),
      isBeside: text.right <= after.left,
      after: { top: after.top, bottom: after.bottom },
      boxes: all.map((box) => at(box, -scrollX, -scrollY)),
      words,
      faults: {
        small: places.filter(({ width, height }) => width < 44 || height < 44).length,
        /** Two neighbours without a space between them. */
        touching: [...root.querySelectorAll('.place + .place')].filter((place) => {
          const between = document.createRange();
          between.setStartAfter(place.previousElementSibling!);
          between.setEndBefore(place);
          return !/\s/.test(between.toString());
        }).length,
        overlapping: places.filter((a, i) => places.some((b, j) => i !== j && b.left < a.right && a.left < b.right && b.top < a.bottom && a.top < b.bottom)).length,
        cut: [...root.querySelectorAll('p, button, div, .place')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.className || e.textContent),
      },
    };
  });

for (const [width, height, size] of [[375, 667, 100], [375, 667, 200], [844, 390, 100]] as const)
  test(`words and sentences are tapped in the text and nothing moves, at ${width}px, with text at ${size}%`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    for (const [lesson, asks] of Object.entries(texts)) {
      await stub(page, 0, lesson); // the newest stub answers
      await open(page, 'Step 1 of 7', `/lessons/${lesson}`);
      await page.addStyleTag({ content: `:root { font-size: ${size}% !important }` });
      const { words } = await textParts(page);
      for (const [index, choices] of asks.entries()) {
        await expect(page.getByText(`Part ${index + 1} of 2`)).toBeVisible();
        const { boxes } = await textParts(page);
        for (const name of choices) {
          await button(page, name).tap();
          await expect(page.locator('app-highlight').getByRole('status')).toContainText(name === choices.at(-1) ? '✓' : '✗');
          await look(page);
          // It may take a moment, because a button that was tapped moves back. The words are the same as in the first part too.
          await expect.poll(async () => {
            const { boxes, words } = await textParts(page);
            return { boxes, words };
          }, { message: name, timeout: 3000 }).toEqual({ boxes, words });
          const now = await textParts(page);
          expect(now.faults, name).toEqual({ small: 0, touching: 0, overlapping: 0, cut: [] });
          expect(await pageFits(page)).toBe(true);
          expect(now.isBeside).toBe(width >= 768);
          expect(now.after.top).toBeGreaterThanOrEqual(0);
          if (size === 200) expect(now.after.top).toBeLessThan(height - 48); // its first line
          else expect(Math.max(now.after.bottom, now.all)).toBeLessThanOrEqual(height);
        }
        const { faint, small, faintBorders } = await measure(page, 'app-highlight');
        expect({ faint, small, faintBorders }).toEqual({ faint: [], small: [], faintBorders: [] });
        if (index === 0) {
          await button(page, 'Next part').tap();
          await look(page);
        }
      }
    }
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
    await expect(listed(page)).toContainText('Step 3 of 7');
    await shot('list');

    await page.getByRole('link', { name: 'Must it be true?' }).tap();
    await expect(heading(page)).toHaveText('Step 3 of 7');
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

    await expect(heading(page)).toHaveText('Step 4 of 7');
    await shot('rule');
    server.place = { step: 6, completed: false };
    await page.reload();
    await expect(heading(page)).toHaveText('Step 7 of 7');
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
    await returnsTo('Step 1 of 7');
    await sortByTap(page, 1);
    await button(page, 'Continue').tap();
    await returnsTo('Step 2 of 7');
    await button(page, 'Continue').tap();
    await returnsTo('Step 3 of 7');
    await sortByTap(page, 3);
    await button(page, 'Continue').tap();
    await returnsTo('Step 4 of 7');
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
    await returnsTo('Step 6 of 7');
    await judgeByTap(page, leaning);
    await button(page, 'Continue').tap();
    await returnsTo('Step 7 of 7');
    await button(page, 'Finish lesson').tap();
    await expect(heading(page)).toHaveText('Lesson finished');
    await look(page);
    await page.getByRole('link', { name: 'All lessons' }).tap();
    await expect(listed(page)).toContainText('✓ Done');
    const { rows } = await owner.query(
      `select xp from learner.xp_events where kind = 'lesson' and ref = $2
         and user_id = (select id::text from neon_auth."user" where email = $1)`,
      [email, slug],
    );
    expect(rows).toEqual([{ xp: 40 }]);
  });
});
