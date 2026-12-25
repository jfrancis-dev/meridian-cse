// Today, the notebook and a mistake: only what needs a real browser. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MistakeCard, MistakeDetail } from '../shared/mistakes.js';
import type { PublicQuestion } from '../shared/question.js';
import { heading, pageFits } from './page-checks.js';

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

/** Answers everything, but `/api/today`, with `more` in it, only when the returned function is called. */
async function stub(page: Page, more: object = {}): Promise<() => void> {
  let arrive!: () => void;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  const replies: [string, unknown][] = [
    ['/api/auth/get-session', { token: 't' }],
    ['/api/me', { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 160, streak: { days: 5, longest: 12, rested: 1 } }],
    ['/api/mistakes', { due: 5, topics: [{ ...detail.topic, skills: [detail.skill] }], mistakes }],
    ['/api/mistakes/*', detail],
  ];
  for (const [path, json] of replies) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.route('**/api/today', async (route) => {
    await arrived;
    await route.fulfill({ json: { open: { id: crypto.randomUUID(), answered: 3, total: 10 }, due: 5, plan: { size: 20, left: 20, lessonDone: true }, ...more } });
  });
  return arrive;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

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
    /** The main button, or the text that takes its place, "Mixed practice" and every tile, with their places. */
    const places = () => page.locator('app-start-plan > :first-child, .halves:not(.more) :is(app-start-practice button, a)')
      .evaluateAll((all) => all.map((e) => [e.textContent!.trim(), JSON.stringify(e.getBoundingClientRect())]));

    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Your level' })).toBeVisible();
    const main = button(page, "Start today's plan");
    await expect(main).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Mixed practice')).toBeInViewport({ ratio: 1 });
    const before = await places();
    expect(before.length).toBeGreaterThan(5);
    const { x, y, width: wide, height: high } = (await main.boundingBox())!;
    for (let i = 0; i < 2; i++) await page.touchscreen.tap(x + wide / 2, y + high / 2);
    await expect(button(page, 'Opening…')).toBeVisible();
    expect(sent).toEqual([]);
    arrive();
    await expect(page.getByRole('link', { name: 'Continue your practice (3 of 10 answered)' })).toBeVisible();
    await expect.poll(() => sent).toEqual([{ id: expect.any(String), kind: 'review', count: 5 }]);
    const stays = async (name: string) => expect((await places()).map(([, place]) => place), name).toEqual(before.map(([, place]) => place));
    await stays('reviews');
    open();
    await expect(heading(page)).toHaveText('Question 1 of 1');
    expect(sent).toHaveLength(1);

    // The other parts have the longest texts. Nothing may move for them either.
    const show = async (name: string, json: object, status = 200) => {
      await page.route('**/api/today', (route) => route.fulfill({ status, json }));
      await page.goto('/');
      await expect(page.getByText(name)).toBeVisible();
      expect(await pageFits(page), name).toBe(true);
      await stays(name);
    };
    const nothing = { open: null, due: 0, diagnostic: null, plan };
    await show('The test has 40 questions.', nothing);
    await show('Continue the starting test (12 of 40 answered)', { ...nothing, diagnostic: { id: 'd-1', answered: 12, total: 40, finished: false } });
    await show('The other 28 can wait until tomorrow.', { ...nothing, due: 40, plan: { ...plan, left: 12 } });
    await show('Done for today', { ...nothing, due: 5, plan: { ...plan, left: 0 } });
    await show('Your plan could not load', { error: 'unavailable', requestId: crypto.randomUUID() }, 503);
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
    ['/', page.getByRole('radio', { name: 'Dark' })],
    ['/mistakes', page.getByRole('listitem').nth(5)],
    [`/mistakes/${detail.questionId}`, button(page, 'Retry')],
  ] as const) {
    await page.goto(address);
    await expect(last).toBeVisible();
    await page.addStyleTag({ content: ':root { font-size: 200% !important; }' });
    expect(await pageFits(page), address).toBe(true);
    const cut = await page.locator('main a').evaluateAll((all) =>
      all.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent!.trim()));
    expect(cut, address).toEqual([]);
  }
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
  expect(await reached(page, 10)).toEqual([
    'Start 5 reviews', 'Mixed practice', 'Choose a topic', 'Mistake Notebook', 'Lessons', 'My cards', 'Sounds and vibration On',
    'Continue your practice (3 of 10 answered)', 'Sign out', 'Automatic',
  ]);
  await page.goto(`/mistakes/${detail.questionId}`);
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveCSS('outline-style', 'none'); // it is no control
  await sideBySide(page.getByText('Logical reasoning · Assumptions'), page.locator('app-explanation'));
  expect(await reached(page, 13)).toEqual([
    'Back to Mistake Notebook', 'Option 1✗ Your answer', 'Option 2✓ Correct answer', 'Option 3', 'Option 4',
    'Why the other options are wrong', "Didn't know how", 'Misread it', 'Rushed', 'Guessed', 'Your note', 'Save note', 'Retry',
  ]);
});
