// Level, XP and streak on a phone. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Page } from '@playwright/test';
import type { Me } from '../shared/api.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { faintTexts, heading, options, pageFits } from './page-checks.js';

let me: Me;

test.beforeEach(async ({ page }) => {
  me = { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 160, streak: { days: 0, longest: 0, rested: 0 } };
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: { token: 't' } }));
  await page.route('**/api/today', (route) => route.fulfill({ json: { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } } }));
  await page.route('**/api/me', (route) => route.fulfill({ json: me }));
  await page.route('**/api/mocks', (route) => route.fulfill({ json: { now: '2027-01-05T02:00:00.000Z', open: null, last: null, older: [], full: true } }));
});

const card = (page: Page) => page.getByRole('region', { name: 'Your level' });
const sentence = 'Level shows effort, not your predicted exam score.';
const covered = 'Two rest days a week are covered.';

async function looksRight(page: Page, name: string) {
  const { checked, faint } = await faintTexts(page);
  expect(checked).toBeGreaterThan(3);
  expect(faint).toEqual([]);
  expect(await pageFits(page)).toBe(true);
  await page.screenshot({ path: `test-results/rewards-${name}.png`, fullPage: true });
}

const cases: [string, number, Me['streak'], string[]][] = [
  ['new', 0, { days: 0, longest: 0, rested: 0 }, ['SG 1', '0 XP', '25 XP to SG 2', sentence, 'A day counts after 5 answers.', covered]],
  ['resting', 24_100, { days: 58, longest: 112, rested: 2 }, [
    'SG 32', '24,100 XP', '1,500 XP to SG 33', sentence, 'Streak: 58 days', 'Longest: 112 days',
    'You rested 2 days. Your streak is safe.',
  ]],
  ['back', 160, { days: 0, longest: 12, rested: 0 }, ['SG 3', '160 XP', '65 XP to SG 4', sentence, 'Welcome back. Longest: 12 days', covered]],
  ['highest', 25_600, { days: 1, longest: 1, rested: 0 }, ['SG 33', '25,600 XP', sentence, 'Streak: 1 day', covered]],
];
for (const colorScheme of ['light', 'dark'] as const)
  test(`Today shows level, XP and streak at 375px in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    for (const [name, xp, streak, lines] of cases) {
      me = { ...me, xp, streak };
      await page.goto('/');
      await expect(card(page).locator('p')).toHaveText(lines);
      await looksRight(page, `today-${name}-${colorScheme}`);
    }
  });

test('the level card is never in the way of the keyboard', async ({ page }) => {
  await page.goto('/');
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Practise 20 questions' })).toBeVisible();
  expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  const reached: string[] = [];
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    reached.push(await page.evaluate(() => (document.activeElement!.closest('label') ?? document.activeElement!).textContent!.trim()));
  }
  expect(reached).toEqual([
    'Practise 20 questions', 'Mixed practice', 'Choose a topic', 'Mistake Notebook', 'Lessons', 'Path', 'Progress', 'Mock exam', 'My cards',
    'Settings',
  ]);
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`the player shows what an answer earned, and Today the new total, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const id = crypto.randomUUID();
    const quiz: QuizSession = {
      id, kind: 'review', finishedAt: null, feedback: {},
      questions: [{
        id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem: 'Which one is right?', stimulus: null,
        options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
      }],
    };
    const paid: Feedback = {
      correct: true, chosen: 1, answer: 1, solution: 'Short.', trap: null, source: null, xp: 30, card: 'cracked', reason: null,
      review: { dueOn: '2027-01-09', streak: 1, mastered: false }, rationales: { 1: 'One.', 2: 'Two.', 3: 'Three.', 4: 'Four.' },
    };
    await page.route('**/api/sessions/**', (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/finish')) return route.fulfill({ json: { answered: 1, correct: 1 } });
      if (!pathname.endsWith('/answers')) return route.fulfill({ json: quiz });
      me = { ...me, xp: me.xp + paid.xp };
      return route.fulfill({ json: paid });
    });
    await page.goto(`/practice/${id}`);
    await expect(heading(page)).toHaveText('Question 1 of 1');
    await options(page).first().tap();
    await expect(page.locator('app-result-panel .status')).toHaveText('Correct');
    await expect(page.getByText('+30 XP', { exact: true })).toBeVisible();
    await looksRight(page, `player-${colorScheme}`);
    await page.waitForTimeout(450); // faster taps at one spot count as a double tap
    await page.getByRole('button', { name: 'See results' }).tap();
    await page.waitForTimeout(450);
    await page.getByRole('link', { name: 'Back to Today' }).tap();
    await expect(card(page)).toContainText('190 XP');
  });
