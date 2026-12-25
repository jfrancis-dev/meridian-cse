// The Mistake Notebook on a phone. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { MistakeCard, MistakeDetail, MistakeList } from '../shared/mistakes.js';
import { faintTexts, heading, options, pageFits } from './page-checks.js';

const long = 'Every permit that was filed before noon was approved, and none of the late ones were. ';
const card = (change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: crypto.randomUUID(), topic: { id: 'logic', name: 'Logical reasoning' },
  skill: { id: 'logic-x', name: 'Assumptions that must be true' }, stem: `**Which one** must be true? ${long.repeat(3).trim()}`,
  state: 'learning', streak: 2, dueOn: '2027-01-09', due: false, timesMissed: 1, reason: null, note: null, notice: null, ...change,
});
const topics: MistakeList['topics'] = [
  { id: 'data', name: 'Data interpretation', skills: [{ id: 'data-x', name: 'Reading a table' }] },
  { id: 'logic', name: 'Logical reasoning', skills: [{ id: 'logic-x', name: 'Assumptions that must be true' }] },
];
const mistakes = [
  card({ due: true, dueOn: '2027-01-02', timesMissed: 3, reason: 'concept' }),
  card({ notice: 'corrected', stem: 'Short.' }),
  card({ notice: 'mastered_before', streak: 3 }),
  card({ dueOn: null }),
  card({ state: 'mastered', streak: 4, dueOn: null, reason: 'guessed' }),
  card({ state: 'retired', dueOn: null, notice: 'withdrawn' }),
];
const withdrawn = (stimulus: MistakeDetail['question']['stimulus'], change: Partial<MistakeDetail> = {}): MistakeDetail => {
  const base = card({ state: 'retired', dueOn: null, notice: 'withdrawn' });
  return {
    ...base,
    question: {
      id: base.questionId, version: 1, topic: 'logic', skill: 'logic-x', stem: 'What follows from this?', stimulus,
      options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option number ${position}`, visual: null })),
    },
    explanation: {
      correct: false, chosen: 2, answer: 4, solution: 'Read each line once more.', trap: 'likely-not-proven',
      source: { title: 'The official source', url: 'https://example.com/a', locator: 'Section 2' },
      rationales: { 1: 'One is too strong.', 2: 'Two is only likely.', 3: 'Three is not said.', 4: 'Four is proven.' },
    },
    canRetry: false,
    ...change,
  };
};

// `getByLabel` also finds the word in the options.
const filter = (page: Page, name: string) => page.getByRole('combobox', { name: new RegExp(`^${name}`) });

let shown: MistakeDetail;
/** False if the server refuses a reason or a note. */
let saves: boolean;

test.beforeEach(async ({ page }) => {
  shown = withdrawn(null);
  saves = true;
  const replies = {
    '/api/auth/get-session': { token: 't' },
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
    '/api/today': { open: { id: crypto.randomUUID(), answered: 3, total: 10 }, due: 5 },
  };
  for (const [path, json] of Object.entries(replies)) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.route('**/api/mistakes**', (route) => {
    const reason = new URL(route.request().url()).searchParams.get('reason');
    return route.fulfill({ json: { due: 5, topics, mistakes: mistakes.filter((m) => !reason || m.reason === reason) } });
  });
  await page.route('**/api/mistakes/*', (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: shown });
    if (!saves) return route.fulfill({ status: 400, json: { error: 'invalid', requestId: crypto.randomUUID() } });
    return route.fulfill({ json: { ...mistakes[0]!, ...route.request().postDataJSON() } });
  });
});

const passage = {
  kind: 'passage' as const,
  data: { title: 'The late permits', paragraphs: ['The first paragraph says who filed.', 'The second one says when.'] },
};
const table = {
  kind: 'table' as const,
  data: { caption: 'Permits per day', columns: ['Day', 'Filed'], rows: [['Monday', 12], ['Tuesday', 31]] },
};
const cases: [string, typeof passage | typeof table | null, string[]][] = [
  ['plain', null, []],
  ['passage', passage, ['The late permits', ...passage.data.paragraphs]],
  ['table', table, ['Permits per day', 'Day', 'Filed', 'Monday', '12', 'Tuesday', '31']],
];
for (const [name, stimulus, texts] of cases)
  test(`a withdrawn ${name} question shows everything`, async ({ page }) => {
    shown = withdrawn(stimulus);
    await page.goto(`/mistakes/${shown.questionId}`);
    await expect(heading(page)).toBeFocused();
    const main = page.getByRole('main');
    if (stimulus?.kind === 'passage' && !(await main.getByText(texts[1]!).isVisible())) await main.getByText(texts[0]!).tap();
    await page.getByText('Why the other options are wrong').tap();
    const { solution, rationales } = shown.explanation;
    for (const text of [
      ...texts, 'Withdrawn', 'No longer in the app. You can still read it here.', 'What follows from this?', solution,
      'The trap: likely not proven', 'The official source', ...Object.values(rationales),
    ])
      await expect(main.getByText(text, { exact: true }).first()).toBeVisible();
    await expect(options(page)).toContainText(['Option number 1', 'Option number 2', 'Option number 3', 'Option number 4']);
    await expect(options(page).nth(1)).toContainText('✗ Your answer');
    await expect(options(page).nth(3)).toContainText('✓ Correct answer');
    await expect(page.getByRole('button', { name: 'Retry' })).toHaveCount(0);
    expect(await pageFits(page)).toBe(true);
  });

for (const colorScheme of ['light', 'dark'] as const)
  test(`Today, list, filters, detail and reason fit 375px in ${colorScheme}, with reduced motion`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const check = async (name: string) => {
      const { checked, faint } = await faintTexts(page);
      expect(checked).toBeGreaterThan(3);
      expect(faint).toEqual([]);
      expect(await pageFits(page)).toBe(true);
      const moving = await page.getByRole('main').locator('button').evaluateAll((all) =>
        all.filter((b) => getComputedStyle(b).transitionDuration !== '0s').length);
      expect(moving).toBe(0);
      await page.screenshot({ path: `test-results/notebook-${name}-${colorScheme}.png`, fullPage: true });
    };
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Start reviews (5 due)' })).toBeVisible();
    await check('today');
    await page.getByRole('link', { name: 'Mistake Notebook' }).tap();
    await expect(page.getByRole('status')).toHaveText('6 mistakes');
    // A long stem is cut after 3 lines.
    const lines = await page.locator('.stem').first().evaluate((e) => e.clientHeight / parseFloat(getComputedStyle(e).lineHeight));
    expect(Math.round(lines)).toBe(3);
    await check('list');
    await filter(page, 'Topic').selectOption('Logical reasoning');
    await filter(page, 'Skill').selectOption('Assumptions that must be true');
    await filter(page, 'Reason').selectOption('Guessed');
    await expect(page.getByRole('status')).toHaveText('1 mistake');
    await filter(page, 'State').selectOption('Mastered');
    await check('filters');
    await page.reload();
    await expect(filter(page, 'Skill')).toHaveValue('logic-x');
    await expect(filter(page, 'Reason')).toHaveValue('guessed');
    await expect(filter(page, 'State')).toHaveValue('mastered');
    await filter(page, 'Reason').selectOption('Rushed');
    await expect(page.getByRole('status')).toHaveText('No mistakes match.');
    await check('no-match');

    shown = withdrawn(table, { ...mistakes[0]!, canRetry: true, note: 'Read the last line first.' });
    await page.goto(`/mistakes/${shown.questionId}`);
    await expect(heading(page)).toBeFocused();
    await expect(page.getByRole('button', { name: "Didn't know how" })).toHaveText(/✓/);
    await check('detail');
    saves = false;
    await page.getByRole('button', { name: 'Rushed' }).tap();
    await expect(page.getByRole('alert')).toBeVisible();
    await check('reason-failed');
  });

async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 16 && !(await target.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(target).toBeFocused();
  expect(await target.evaluate((e) => getComputedStyle(e).outlineStyle)).toBe('solid');
}

test('works by keyboard, and Back keeps the filters', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Start reviews (5 due)' })).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: 'Start reviews (5 due)' }));
  await tabTo(page, page.getByRole('link', { name: 'Mistake Notebook' }));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('6 mistakes');
  await tabTo(page, filter(page, 'Reason'));
  await page.keyboard.press('G'); // the first that starts with it
  await expect(page).toHaveURL(/\?reason=guessed$/);
  await expect(page.getByRole('status')).toHaveText('1 mistake');
  await expect(filter(page, 'Reason')).toBeFocused();
  shown = withdrawn(null, { ...mistakes[4]!, canRetry: true });
  await tabTo(page, page.getByRole('listitem').getByRole('link'));
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Your mistake');
  await expect(heading(page)).toBeFocused();
  const reason = page.getByRole('button', { name: "Didn't know how" }); // the longest
  await tabTo(page, reason);
  const below = async () => (await page.getByLabel('Your note').boundingBox())!.y;
  const before = await below();
  await page.keyboard.press('Space');
  await expect(reason).toHaveAttribute('aria-pressed', 'true');
  await expect(reason).toBeFocused();
  expect(await below()).toBe(before); // nothing moves under her finger
  await tabTo(page, page.getByLabel('Your note'));
  await page.keyboard.type('Slow down.');
  await tabTo(page, page.getByRole('button', { name: 'Save note' }));
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await tabTo(page, page.getByRole('button', { name: 'Retry' }));
  await page.goBack();
  await expect(page).toHaveURL(/\/mistakes\?reason=guessed$/);
  await expect(filter(page, 'Reason')).toHaveValue('guessed');
  await expect(page.getByRole('status')).toHaveText('1 mistake');
});
