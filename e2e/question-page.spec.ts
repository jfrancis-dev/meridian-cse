// The question page and the results: what fits on the screen, and that nothing covers what she needs. Every reply is a
// stub, so this needs no sign-in. The questions are real, read from the development branch.
import { expect, test, type Page, type Route } from '@playwright/test';
import pg from 'pg';
import type { MistakeDetail } from '../shared/mistakes.js';
import { publicQuestion, type PublicQuestion } from '../shared/question.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { heading, measure, nextButton, options, pageFits, settle } from './page-checks.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

let plain: (PublicQuestion & { slug: string })[];
let longestReason: string;
let usualReason: string;
let longestPassage: PublicQuestion;
let widestTable: PublicQuestion;
let figures: PublicQuestion[];
/** One question about each chart, and those with the least room. */
let charts: PublicQuestion[];
let tightCharts: PublicQuestion[];

test.beforeAll(async () => {
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  const read = async (where: string) => {
    const { rows } = await db.query(
      `select q.id, q.slug, q.version, q.topic_id as topic, q.skill_id as skill, q.stem,
         case when s.id is not null then jsonb_build_object('kind', s.kind, 'data', s.data) end as stimulus,
         (select jsonb_agg(jsonb_build_object('position', o.position, 'body', o.body, 'visual', o.visual)
            order by o.position) from question_options o where o.question_id = q.id) as options
       from questions q left join stimuli s on s.id = q.stimulus_id where ${where}`,
    );
    return rows.map((row) => ({ ...publicQuestion.parse(row), slug: row.slug as string }));
  };
  plain = await read('q.stimulus_id is null and length(q.stem) <= 247');
  longestPassage = (await read(`s.kind = 'passage' order by length(s.data::text) desc, q.slug limit 1`))[0]!;
  widestTable = (await read(`s.kind = 'table' order by jsonb_array_length(s.data->'columns') desc, length(s.data::text) desc, q.slug limit 1`))[0]!;
  figures = await read(`s.kind = 'figure_series' order by q.slug`);
  const chartsWhere = (more: string) =>
    read(`s.kind = 'chart' and q.id = (select o.id from questions o where o.stimulus_id = s.id order by o.slug limit 1) ${more} order by s.id`);
  charts = await chartsWhere('');
  tightCharts = await chartsWhere(`and s.id in ('market-fees-target-bars', 'egg-collection-bars', 'print-shop-profit-bars', 'cooking-fuel-pie')`);
  const { rows } = await db.query('select rationale from question_options order by length(rationale) desc, rationale');
  longestReason = rows[0].rationale;
  usualReason = rows[Math.floor(rows.length / 2)].rationale;
  await db.end();
});

const short = (n: number, body = (position: number) => `Option ${position}`): PublicQuestion => ({
  id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem: `Which one is right? (${n})`, stimulus: null,
  options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: body(position), visual: null })),
});
const right: Feedback = {
  correct: true, chosen: 1, answer: 1, solution: 'Read each line once more.', trap: 'likely-not-proven', xp: 10, card: null,
  source: { title: 'The official source', url: 'https://example.com/a', locator: 'Section 2' }, review: null, reason: null,
  rationales: { 1: 'One is proven.', 2: 'Two is only likely.', 3: 'Three is not said.', 4: 'Four is too strong.' },
};
/** She chose 1, and the last option is right. */
const missed = (): Feedback => ({
  ...right, correct: false, answer: 4, xp: 0, rationales: { ...right.rationales, 1: longestReason },
});

/** Opens a practice with these questions. The answers get these replies, in this order. */
async function open(page: Page, questions: PublicQuestion[], replies: Feedback[], change: Partial<QuizSession> = {}) {
  const quiz: QuizSession = { id: crypto.randomUUID(), kind: 'practice', finishedAt: null, feedback: {}, questions, ...change };
  const left = [...replies];
  const sent: string[] = [];
  const json = {
    '/api/auth/get-session': { token: 't' }, '/api/today': { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } },
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
  };
  for (const [path, reply] of Object.entries(json)) await page.route(`**${path}`, (route) => route.fulfill({ json: reply }));
  await page.route('**/api/mistakes/*', (route) => {
    sent.push(route.request().postData()!);
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/sessions/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/finish')) {
      const all = [...Object.values(quiz.feedback), ...replies];
      return route.fulfill({ json: { answered: all.length, correct: all.filter((f) => f.correct).length } });
    }
    return route.fulfill({ json: pathname.endsWith('/answers') ? left.shift() : quiz });
  });
  await page.goto(`/practice/${quiz.id}`);
  await expect(heading(page)).toHaveText(/^(Question 1 of|You got)/);
  return sent;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const panel = (page: Page) => page.locator('app-result-panel');
const answer = async (page: Page, place = 0) => {
  await options(page).nth(place).tap();
  await expect(panel(page).locator('.status')).toHaveText(/orrect/);
  await settle(page);
};
const boxOf = async (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((e) => {
    const { top, bottom, left, right, height } = e.getBoundingClientRect();
    return { top, bottom, left, right, height };
  });
/** Without any scrolling by the test: the right option is on the screen, above what stays at the bottom. */
const rightShows = async (page: Page, what: string) => {
  const inPage = await panel(page).evaluate((e) => getComputedStyle(e).display === 'contents');
  const edge = (await boxOf(page, inPage ? 'app-result-panel .actions' : 'app-result-panel')).top;
  const { top, bottom } = await boxOf(page, 'app-question button.right');
  expect(top, what).toBeGreaterThanOrEqual(0);
  expect(bottom, what).toBeLessThanOrEqual(edge);
  // Hers too, if there is room for both with 8 px around them.
  const hers = await boxOf(page, 'app-question button.wrong');
  if (Math.max(bottom, hers.bottom) - Math.min(top, hers.top) > edge - 16) return;
  expect(hers.top, `${what}, hers`).toBeGreaterThanOrEqual(0);
  expect(hers.bottom, `${what}, hers`).toBeLessThanOrEqual(edge);
};
const scrollTo = async (page: Page, where: 'top' | 'end') => {
  await page.evaluate((where) => window.scrollTo({ top: where === 'top' ? 0 : document.body.scrollHeight, behavior: 'instant' }), where);
  await settle(page);
};

test('every question without a passage, with up to 247 characters, shows its four options at 375 x 667', async ({ page }) => {
  await open(page, [plain[0]!], []);
  const start = (await boxOf(page, '.stem')).top;
  // The way out is easy to hit, and ends above the question.
  const out = await boxOf(page, 'app-today-link a');
  expect(out.height).toBeGreaterThanOrEqual(44);
  expect(out.top).toBeGreaterThanOrEqual(0);
  expect(out.bottom).toBeLessThanOrEqual(start);
  const width = await page.locator('app-question').evaluate((e) => e.clientWidth);

  await page.route('**/dev/questions.json', (route) => route.fulfill({ json: plain.map((question) => ({ question, result: null })) }));
  await page.goto('/dev/questions');
  await expect(page.locator('app-question')).toHaveCount(plain.length);
  expect(await page.locator('app-question').first().evaluate((e) => e.clientWidth)).toBe(width);
  const heights = await page.locator('app-question').evaluateAll((all) =>
    all.map((q) => {
      const last = [...q.querySelectorAll('.options button')].at(-1)!;
      return last.getBoundingClientRect().bottom - q.querySelector('.stem')!.getBoundingClientRect().top;
    }),
  );
  const ends = plain.map(({ slug }, i) => ({ slug, end: Math.round(start + heights[i]!) })).sort((a, b) => b.end - a.end);
  console.log(`${ends.length} questions, the longest ends at:`, JSON.stringify(ends.slice(0, 5)));
  expect(ends.length).toBeGreaterThan(1000);
  expect(ends.filter(({ end }) => end > 667)).toEqual([]);
  const small = await page.locator('.options button').evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height < 48).length);
  expect(small).toBe(0);
});

test('after an answer, the next button is on the screen, and the panel covers at most 60%', async ({ page }) => {
  const long = plain.reduce((a, b) => (a.stem.length > b.stem.length ? a : b));
  /** At the top, at the end and where it was. */
  const inReach = async (name: 'Next question' | 'See results', closed: boolean) => {
    for (const where of [null, 'top', 'end'] as const) {
      if (where) await scrollTo(page, where);
      await expect(button(page, name), `${name}, ${where}`).toBeInViewport({ ratio: 1 });
      const covered = await boxOf(page, closed ? 'app-result-panel' : 'app-result-panel .actions');
      expect(covered.height, `${name}, ${where}`).toBeLessThanOrEqual(667 * 0.6);
      expect(covered.bottom).toBeLessThanOrEqual(667);
    }
  };
  await open(page, [longestPassage, long, short(3)], [missed(), right, missed()]);
  await answer(page);
  await inReach('Next question', true);
  await expect(panel(page).locator('.reason')).toHaveText(longestReason.replaceAll('**', ''));
  await scrollTo(page, 'top');
  expect(Math.round((await boxOf(page, 'app-result-panel')).bottom)).toBe(667);
  await button(page, 'Explain more').tap();
  await inReach('Next question', false);
  await page.waitForTimeout(450);
  await nextButton(page).tap();
  await expect(heading(page)).toHaveText('Question 2 of 3');
  await page.waitForTimeout(450);
  await answer(page);
  await inReach('Next question', true);
  await page.waitForTimeout(450);
  await nextButton(page).tap();
  await expect(heading(page)).toHaveText('Question 3 of 3');
  await page.waitForTimeout(450);
  await answer(page);
  await inReach('See results', true);

  // Text twice as large, and then a phone on its side.
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  await expect(button(page, 'See results')).toBeInViewport({ ratio: 1 });
  expect((await boxOf(page, 'app-result-panel')).height).toBeLessThanOrEqual(667 * 0.6 + 1);
  expect(await pageFits(page)).toBe(true);
  const wide = await page.locator('app-miss-reason button').evaluateAll((all) =>
    all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent!.trim()));
  expect(wide).toEqual([]);
  await page.route('**/finish', (route) => route.abort());
  await page.locator('app-result-panel .summary').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await button(page, 'See results').tap();
  // The message is taller than the summary now, so she can't see all of it at once.
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 0.5 });
  await page.evaluate(() => (document.documentElement.style.fontSize = ''));
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(button(page, 'See results')).toBeInViewport({ ratio: 1 });
  const stays = (await boxOf(page, 'app-result-panel .actions')).height; // the rest is a part of the page here
  expect(stays).toBeGreaterThan(0);
  expect(stays).toBeLessThanOrEqual(375 * 0.6 + 1);
});

test('the panel says how it went, all marks are above it, and "Explain more" shows the rest', async ({ page }) => {
  const sent = await open(page, [short(1), short(2)], [right, missed()]);
  const marksShow = async () => {
    const edge = (await boxOf(page, 'app-result-panel')).top;
    const places = await options(page).evaluateAll((all) => all.map((b) => b.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })));
    expect(places).toHaveLength(4);
    for (const { top, bottom } of places) {
      expect(top).toBeGreaterThanOrEqual(0);
      expect(bottom).toBeLessThanOrEqual(edge);
    }
  };
  await answer(page);
  await marksShow();
  await expect(panel(page).locator('.status')).toHaveText('Correct');
  const sign = () => panel(page).locator('.status').evaluate((e) => getComputedStyle(e, '::before').content);
  expect(await sign()).toContain('✓');
  await expect(panel(page).getByText('+10 XP', { exact: true })).toBeVisible();
  await expect(panel(page).locator('.reason')).toHaveText('One is proven.');
  await expect(page.locator('app-miss-reason, app-explanation')).toHaveCount(0);
  await page.waitForTimeout(450);
  await nextButton(page).tap();
  await expect(heading(page)).toHaveText('Question 2 of 2');
  await page.waitForTimeout(450);

  await answer(page);
  await marksShow();
  expect(await sign()).toContain('✗');
  await expect(panel(page).getByText(/XP/)).toHaveCount(0);
  await expect(page.locator('app-miss-reason').getByRole('button')).toHaveText([/Didn't know how/, /Misread it/, /Rushed/, /Guessed/]);
  await button(page, 'Rushed').tap();
  await button(page, 'Explain more').tap();
  const explanation = page.getByRole('region', { name: 'Explanation' });
  await expect(explanation).toBeFocused();
  expect(Math.round((await explanation.boundingBox())!.y)).toBeGreaterThanOrEqual(0);
  await expect(explanation).toBeInViewport();
  await expect(explanation.getByRole('heading')).toHaveText(['Why your answer is wrong', 'Why the correct answer is right']);
  for (const text of [longestReason.replaceAll('**', ''), 'Four is too strong.', 'Read each line once more.', 'The trap: likely not proven', 'The official source'])
    await expect(explanation.getByText(text)).toBeVisible();
  await explanation.getByText('Why the other options are wrong').tap();
  await expect(explanation.getByText('Two is only likely.')).toBeVisible();
  await expect(button(page, 'Rushed')).toHaveAttribute('aria-pressed', 'true');
  expect(sent).toEqual(['{"reason":"rushed"}']);
});

test('if the results do not load, she sees why, also below a long explanation', async ({ page }) => {
  await open(page, [short(1)], [missed()]);
  await page.route('**/finish', (route) => route.fulfill({ status: 400, json: { error: 'invalid', requestId: 'abc-123' } }));
  await answer(page);
  await button(page, 'Explain more').tap();
  await scrollTo(page, 'end');
  await page.waitForTimeout(450); // faster taps at one spot count as a double tap
  await button(page, 'See results').tap();
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('abc-123')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'See results')).toBeInViewport({ ratio: 1 });
});

test('by keyboard, the panel never covers what has the focus', async ({ page }) => {
  const long = plain.reduce((a, b) => (a.stem.length > b.stem.length ? a : b));
  await open(page, [long, short(2)], [missed(), right]);
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveCSS('outline-style', 'none');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(panel(page).locator('.status')).toHaveText(/orrect/);
  await settle(page);

  /** Tabs through the page, and returns the names of what it reached. */
  const tabThrough = async (cover: string, until: string) => {
    const reached: string[] = [];
    for (let i = 0; i < 20 && reached.at(-1) !== until; i++) {
      await page.keyboard.press('Tab');
      await settle(page);
      const seen = await page.evaluate((cover) => {
        const [focused, over] = [document.activeElement!, document.querySelector(cover)!];
        const [box, edge] = [focused.getBoundingClientRect(), over.getBoundingClientRect().top];
        return { name: focused.textContent!.trim(), inside: over.contains(focused), top: box.top, bottom: box.bottom, edge };
      }, cover);
      reached.push(seen.name);
      expect(seen.top, seen.name).toBeGreaterThanOrEqual(0);
      expect(seen.bottom, seen.name).toBeLessThanOrEqual(seen.inside ? 667 : seen.edge);
    }
    expect(reached.at(-1)).toBe(until);
    return reached;
  };
  const closed = await tabThrough('app-result-panel', 'Next question');
  expect(closed).toContain('Report a problem');
  expect(closed).toContain('Explain more');
  await page.keyboard.press('Shift+Tab');
  await expect(button(page, 'Explain more')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('app-explanation')).toBeFocused();
  await expect(page.locator('app-explanation')).toHaveCSS('outline-style', 'none');
  const opened = await tabThrough('app-result-panel .actions', 'Next question');
  expect(opened).toContain('The official source');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Question 2 of 2');
  await expect(heading(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  for (let i = 0; i < 8 && !(await button(page, 'See results').evaluateAll((all) => all[0] === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('You got 1 of 2');
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveCSS('outline-style', 'none');
});

test('a field of the report form that gets the focus is not covered, and its text stays', async ({ page }) => {
  await open(page, [short(1), short(2)], [missed()]);
  await button(page, 'Report a problem').tap();
  await page.getByLabel('Note (optional)').fill('Half a note');
  await options(page).first().scrollIntoViewIfNeeded();
  await answer(page);
  await expect(page.getByLabel('Note (optional)')).toHaveValue('Half a note');
  await page.getByLabel('Note (optional)').focus();
  await settle(page);
  expect((await boxOf(page, 'textarea')).bottom).toBeLessThanOrEqual((await boxOf(page, 'app-result-panel')).top);
});

for (const kind of ['passage', 'table'] as const)
  test(`on a computer a ${kind} stands beside the question, and the options stay on the screen`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const rows = Array.from({ length: 40 }, (_, i) => [`Row ${i}`, i, i * 2]);
    const table: PublicQuestion = { ...short(1), stimulus: { kind: 'table', data: { caption: 'Permits', columns: ['Day', 'Jan', 'Feb'], rows } } };
    const long: PublicQuestion = {
      ...longestPassage,
      // Three times as long as the longest one, so that it must scroll.
      stimulus: longestPassage.stimulus?.kind === 'passage'
        ? { kind: 'passage', data: { ...longestPassage.stimulus.data, paragraphs: Array(3).fill(longestPassage.stimulus.data.paragraphs).flat() } }
        : null,
    };
    for (const question of kind === 'table' ? [table] : [longestPassage, long]) {
      await open(page, [question], []);
      const [stimulus, side] = [await boxOf(page, `app-${kind === 'table' ? 'data-table' : 'passage'}`), await boxOf(page, '.stem')];
      expect(stimulus.right).toBeLessThan(side.left);
      const allShow = async () => {
        for (let i = 0; i < 4; i++) await expect(options(page).nth(i)).toBeInViewport({ ratio: 1 });
      };
      await allShow();
      await scrollTo(page, 'end');
      if (question !== longestPassage) expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
      await allShow();
      expect(await pageFits(page)).toBe(true);
      await expect(button(page, 'Hide passage')).toHaveCount(0);
    }
  });

test('from 768px, and on a phone on its side, a passage or table stands beside the question, and everything can be reached', async ({ page }) => {
  test.setTimeout(90_000);
  const usual: Feedback = { ...missed(), rationales: { ...right.rationales, 1: usualReason } };
  const cases = [
    ...([[768, 1024], [768, 600], [853, 600], [844, 390], [932, 430]] as const).map((size) => [...size, longestPassage] as const),
    ...([[853, 600], [844, 390]] as const).map((size) => [...size, widestTable] as const),
  ];
  for (const [width, height, question] of cases) {
    await page.setViewportSize({ width, height });
    await open(page, [question, short(2)], [usual]);
    const what = `${question.stimulus!.kind}, ${width} x ${height}`;
    const low = height < 480;
    expect((await boxOf(page, '.stimulus')).right, what).toBeLessThan((await boxOf(page, '.stem')).left);
    expect(await pageFits(page), what).toBe(true);
    for (let i = 0; i < 4; i++) {
      await options(page).nth(i).scrollIntoViewIfNeeded();
      await expect(options(page).nth(i), what).toBeInViewport({ ratio: 1 });
    }
    await scrollTo(page, 'top');
    await answer(page);

    await rightShows(page, what);
    // She also sees the result, and all of what she can do now. On a phone on its side she scrolls down for it.
    const reasons = page.locator('app-miss-reason').getByRole('button');
    await expect(reasons).toHaveCount(4);
    if (low) await scrollTo(page, 'end');
    await expect(panel(page).locator('.status'), what).toBeInViewport({ ratio: 1 });
    const cut = await panel(page).locator('button').evaluateAll((all) => {
      const [summary, actions] = ['.summary', '.actions'].map((part) => document.querySelector(`app-result-panel ${part}`)!);
      const edge = Math.min(actions!.getBoundingClientRect().top, summary!.getBoundingClientRect().bottom);
      return all.filter((b) => {
        const { top, bottom } = b.getBoundingClientRect();
        return top < 0 || bottom > (actions!.contains(b) ? innerHeight : edge);
      }).map((b) => b.textContent!.trim());
    });
    expect(cut, what).toEqual([]);
    const scrolls = await page.locator('app-result-panel .summary').evaluate((e) => getComputedStyle(e).overflowY);
    expect(scrolls, what).toBe(low ? 'visible' : 'auto');
    if (!low) expect((await boxOf(page, 'app-result-panel')).height, what).toBeLessThanOrEqual(height * 0.6);

    for (const where of ['top', 'end'] as const) {
      await scrollTo(page, where);
      await expect(nextButton(page), `${what}, ${where}`).toBeInViewport({ ratio: 1 });
    }
    // Some place of the page shows each option above what sticks at the bottom.
    for (let i = 0; i < 4; i++) {
      const seen = await options(page).nth(i).evaluate((e, low) => {
        const cover = document.querySelector(low ? 'app-result-panel .actions' : 'app-result-panel')!;
        for (let y = 0; y <= document.body.scrollHeight; y += 20) {
          window.scrollTo({ top: y, behavior: 'instant' });
          const { top, bottom } = e.getBoundingClientRect();
          if (top >= 0 && bottom <= cover.getBoundingClientRect().top) return true;
        }
        return false;
      }, low);
      expect(seen, `${what}, option ${i + 1}`).toBe(true);
    }
    expect(await pageFits(page), what).toBe(true);
    await page.waitForTimeout(450);
    await nextButton(page).tap();
    await expect(heading(page)).toHaveText('Question 2 of 2');
  }
  // With the longest reason the panel may scroll, but the reasons have begun.
  await page.setViewportSize({ width: 853, height: 600 });
  await open(page, [longestPassage], [missed()]);
  await answer(page);
  const first = await boxOf(page, 'app-miss-reason button');
  expect(first.top + 10).toBeLessThan((await boxOf(page, 'app-result-panel .summary')).bottom);
});

test('after a miss the right option is on the screen at every size, wherever she tapped', async ({ page }) => {
  test.setTimeout(90_000);
  const long = plain.reduce((a, b) => (a.stem.length > b.stem.length ? a : b));
  for (const [width, height] of [[844, 390], [911, 430], [853, 600], [375, 667]] as const)
    for (const question of [longestPassage, long])
      for (const [chosen, answered] of [[1, 4], [4, 1], [2, 3]] as const) {
        await page.setViewportSize({ width, height });
        const reply = { ...missed(), chosen, answer: answered, rationales: { ...right.rationales, [chosen]: usualReason } };
        await open(page, [question, short(2)], [reply]);
        // The option she taps is at the top of the screen, so an earlier one is above it.
        await options(page).nth(chosen - 1).evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 8, behavior: 'instant' }));
        await answer(page, chosen - 1);
        const what = `${width} x ${height}, ${question.stimulus ? 'passage' : 'no passage'}, ${chosen} instead of ${answered}`;
        await rightShows(page, what);
        await expect(nextButton(page), what).toBeInViewport({ ratio: 1 });
      }
});

test('on a phone on its side, after "Try again" by keyboard the right option is on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [chosen, answered] of [[4, 1], [1, 4]] as const) {
    const reply = { ...missed(), chosen, answer: answered, rationales: { ...right.rationales, [chosen]: usualReason } };
    await open(page, [longestPassage, short(2)], [reply]);
    const address = '**/api/sessions/*/answers';
    const cut = (route: Route) => route.abort();
    await page.route(address, cut);
    await options(page).nth(chosen - 1).focus();
    await page.keyboard.press('Enter');
    const again = button(page, 'Try again');
    await expect(again).toBeVisible(); // after 7 seconds of trying
    await page.unroute(address, cut);
    await again.focus();
    await page.keyboard.press('Enter');
    await expect(panel(page).locator('.status')).toHaveText(/orrect/);
    await expect(panel(page).locator('.status')).toBeFocused();
    await settle(page);
    await rightShows(page, `${chosen} instead of ${answered}`);
  }
});

/** Each figure and each option in turn can be brought whole onto the screen. */
const allReachable = async (page: Page, what: string) => {
  for (const part of await page.locator('app-figure-series app-figure, app-question .options button').all()) {
    await part.evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' })); // at the edge, a part of a pixel is cut off
    await expect(part, what).toBeInViewport({ ratio: 1 });
  }
};
/** The narrowest figure in the rows, and how many rows have a figure on a second line. */
const rowsOf = (page: Page) =>
  page.locator('app-figure-series').evaluateAll((rows) => {
    const boxes = rows.map((row) => [...row.querySelectorAll('app-figure')].map((e) => e.getBoundingClientRect()));
    return {
      narrowest: Math.min(...boxes.flat().map((box) => box.width)),
      broken: boxes.filter((row) => row.some((box) => Math.abs(box.top - row[0]!.top) > 1)).length,
    };
  });
/** In how many columns the options of each question stand. */
const columnsOf = (page: Page) =>
  page.locator('app-question .options').evaluateAll((all) =>
    all.map((options) => new Set([...options.querySelectorAll('button')].map((b) => Math.round(b.getBoundingClientRect().left))).size));

test('all 13 figure questions fit: the row and four options at 375 x 667, and beside each other when it is wider', async ({ page }) => {
  expect(figures).toHaveLength(13);
  await open(page, [figures[0]!], []);
  const start = (await boxOf(page, '.stimulus')).top;
  await page.route('**/dev/questions.json', (route) => route.fulfill({ json: figures.map((question) => ({ question, result: null })) }));
  await page.goto('/dev/questions');
  await expect(page.locator('app-question')).toHaveCount(13);
  await expect(page.locator('.options.pictures button app-figure')).toHaveCount(52);
  const heights = await page.locator('app-question').evaluateAll((all) =>
    all.map((q) => {
      const bottoms = [...q.querySelectorAll('.options button')].map((b) => b.getBoundingClientRect().bottom);
      return Math.max(...bottoms) - q.querySelector('.stimulus')!.getBoundingClientRect().top;
    }),
  );
  console.log('The longest figure question ends at:', Math.round(start + Math.max(...heights)));
  expect(start + Math.max(...heights)).toBeLessThanOrEqual(667);
  const usual = await rowsOf(page);
  expect(usual.broken).toBe(0);
  expect(usual.narrowest).toBeGreaterThanOrEqual(50);
  expect(await columnsOf(page)).toEqual(Array(13).fill(2));
  expect(await pageFits(page)).toBe(true);

  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  const large = await rowsOf(page);
  expect(large.broken).toBe(0);
  expect(large.narrowest).toBeGreaterThanOrEqual(44);
  expect(await columnsOf(page)).toEqual(Array(13).fill(1));
  expect(await pageFits(page)).toBe(true);

  const countOf = (q: PublicQuestion) => (q.stimulus?.kind === 'figure_series' ? q.stimulus.data.figures.length : 0);
  const longest = figures.reduce((a, b) => (a.stem.length > b.stem.length ? a : b));
  const five = figures.find((q) => countOf(q) === 5 && q.id !== longest.id)!;
  for (const [width, height] of [[768, 1024], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const question of [longest, five]) {
      const what = `${width} x ${height}, ${question.stem.length} characters`;
      await open(page, [question], []);
      expect((await boxOf(page, '.stimulus')).right, what).toBeLessThan((await boxOf(page, '.stem')).left);
      expect((await rowsOf(page)).broken, what).toBe(0);
      expect(await pageFits(page), what).toBe(true);
      await allReachable(page, what);
    }
  }

  // The same question in the notebook.
  const { xp, card, review, ...explanation } = missed();
  const mistake: MistakeDetail = {
    questionId: five.id, topic: { id: 'logic', name: 'Logical reasoning' }, skill: { id: 'logic-figure', name: 'Figure series' },
    stem: five.stem, state: 'learning', streak: 0, dueOn: '2027-01-09', due: false, timesMissed: 1, reason: null, note: null,
    notice: null, question: five, explanation, canRetry: false,
  };
  await page.route('**/api/mistakes/*', (route) => route.fulfill({ json: mistake }));
  for (const [width, height, text] of [[375, 667, ''], [375, 667, '200%'], [768, 1024, ''], [844, 390, '']] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/mistakes/${five.id}`);
    await expect(heading(page)).toHaveText('Your mistake');
    await page.getByText('Why the other options are wrong').tap();
    await expect(page.locator('app-explanation li app-figure').first()).toBeVisible();
    await page.evaluate((text) => (document.documentElement.style.fontSize = text), text);
    const what = `notebook, ${width} x ${height}, text ${text || 'as usual'}`;
    expect((await rowsOf(page)).broken, what).toBe(0);
    expect(await columnsOf(page), what).toEqual([text ? 1 : 2]);
    expect(await pageFits(page), what).toBe(true);
    await allReachable(page, what);
  }
});

test('after a miss in a figure question the right option is on the screen, and on a phone all four are', async ({ page }) => {
  const longest = figures.reduce((a, b) => (a.stem.length > b.stem.length ? a : b));
  for (const [width, height] of [[375, 667], [844, 390]] as const)
    for (const [chosen, answered] of [[4, 1], [1, 4]] as const) {
      await page.setViewportSize({ width, height });
      const reply = { ...missed(), chosen, answer: answered, rationales: { ...right.rationales, [chosen]: usualReason } };
      await open(page, [longest, short(2)], [reply]);
      // The option she taps is at the top of the screen, if the page is long enough.
      await options(page).nth(chosen - 1).evaluate((e) => window.scrollBy({ top: e.getBoundingClientRect().top - 8, behavior: 'instant' }));
      await answer(page, chosen - 1);
      const what = `${width} x ${height}, ${chosen} instead of ${answered}`;
      await rightShows(page, what);
      if (width > 375) continue;
      const edge = (await boxOf(page, 'app-result-panel')).top;
      const places = await options(page).evaluateAll((all) => all.map((b) => b.getBoundingClientRect()).map(({ top, bottom }) => ({ top, bottom })));
      expect(places).toHaveLength(4);
      for (const { top, bottom } of places) {
        expect(top, what).toBeGreaterThanOrEqual(0);
        expect(bottom, what).toBeLessThanOrEqual(edge);
      }
    }
});

/** What is wrong with the texts of the charts on the page: cut, too small, or on each other, a bar, a point or a slice. */
const chartProblems = (page: Page) =>
  page.locator('app-chart').evaluateAll((all) => {
    const problems: string[] = [];
    let numbers = 0;
    for (const chart of all) {
      const caption = chart.querySelector('p')!.textContent!.slice(0, 30);
      const note = (problem: string) => problems.push(`${caption}: ${problem}`);
      const scroll = chart.querySelector('.scroll')!;
      const boxOf = (e: Element) => {
        const range = document.createRange();
        range.selectNodeContents(e); // the text itself, not the whole line
        return (e instanceof SVGElement ? e : range).getBoundingClientRect();
      };
      const drawing = scroll.querySelector('[aria-hidden]')!;
      const texts = [...drawing.querySelectorAll('p, li span, text, .labels span, .label')].map((e) => ({ e, name: e.textContent!.trim(), box: boxOf(e) }));
      numbers += drawing.querySelectorAll('text, .label').length;
      const meet = (a: DOMRect, b: DOMRect) =>
        Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top);
      const outer = scroll.getBoundingClientRect();
      // Where it stands in what can be scrolled.
      const right = outer.left + scroll.scrollWidth - scroll.scrollLeft;
      texts.forEach(({ e, name, box }, i) => {
        if (box.width === 0) note(`${name} is not drawn`);
        if (parseFloat(getComputedStyle(e).fontSize) < 16) note(`${name} is small`);
        if (box.left < outer.left - scroll.scrollLeft || box.right > right || box.top < outer.top || box.bottom > outer.bottom) note(`${name} is cut`);
        for (const other of texts.slice(i + 1)) if (meet(box, other.box)) note(`${name} touches ${other.name}`);
        for (const mark of drawing.querySelectorAll('.mark')) if (meet(box, mark.getBoundingClientRect())) note(`${name} is on a bar or point`);
        const pie = drawing.querySelector('.box svg')?.getBoundingClientRect();
        if (!pie) return;
        const [x, y] = [pie.left + pie.width / 2, pie.top + pie.height / 2];
        const away = Math.hypot(x - Math.min(Math.max(x, box.left), box.right), y - Math.min(Math.max(y, box.top), box.bottom));
        if (away < (pie.width * 4) / 18 + 1) note(`${name} is on a slice`);
      });
    }
    return { numbers, problems, scrolling: all.filter((c) => [...c.querySelectorAll('.scroll')].some((s) => s.scrollWidth > s.clientWidth)).length };
  });

test('all 12 charts can be read: every number and label is whole and stands alone, on a phone, beside the question and with large text', async ({ page }) => {
  const valuesOf = (questions: PublicQuestion[]) =>
    questions.flatMap((q) => (q.stimulus?.kind === 'chart' ? q.stimulus.data.series.flatMap((one) => one.values) : [])).length;
  expect([charts.length, tightCharts.length]).toEqual([12, 4]);
  await open(page, [charts[0]!], []);
  await page.route('**/dev/questions.json', (route) => route.fulfill({ json: charts.map((question) => ({ question, result: null })) }));
  await page.goto('/dev/questions');
  await expect(page.locator('app-chart')).toHaveCount(12);
  for (const [width, height] of [[375, 667], [360, 640]] as const) {
    await page.setViewportSize({ width, height });
    expect(await chartProblems(page), `${width}`).toEqual({ numbers: valuesOf(charts), problems: [], scrolling: 0 });
    expect(await pageFits(page), `${width}`).toBe(true);
  }

  // With large text the drawing scrolls inside its panel, and each number can be brought into view.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  expect(await chartProblems(page), 'large text').toEqual({ numbers: valuesOf(charts), problems: [], scrolling: 12 });
  expect(await pageFits(page)).toBe(true);
  const hidden = await page.locator('app-chart :is(text, .label, .labels span)').evaluateAll((all) =>
    all.filter((e) => {
      e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
      const [box, panel] = [e.getBoundingClientRect(), e.closest('.scroll')!.getBoundingClientRect()];
      return box.left < panel.left || box.right > panel.right || box.top < 0 || box.bottom > innerHeight;
    }).map((e) => e.textContent));
  expect(hidden).toEqual([]);

  for (const [width, height] of [[375, 667], [768, 1024], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    for (const question of tightCharts) {
      const what = `${width} x ${height}, ${question.stem}`;
      await open(page, [question], []);
      expect(await chartProblems(page), what).toEqual({ numbers: valuesOf([question]), problems: [], scrolling: 0 });
      expect(await pageFits(page), what).toBe(true);
      if (width > 375) expect((await boxOf(page, '.stimulus')).right, what).toBeLessThan((await boxOf(page, '.stem')).left);
      // Tab goes from the heading to the first option, without a stop at the table that nobody sees.
      await expect(heading(page)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(options(page).first(), what).toBeFocused();
    }
  }
});

test('she can hide a passage and show it again on a phone, and on a computer it always shows', async ({ page }) => {
  await open(page, [longestPassage, { ...longestPassage, id: crypto.randomUUID() }], [right]);
  const text = page.locator('app-passage p');
  await expect(text.first()).toBeVisible();
  await button(page, 'Hide passage').tap();
  await expect(text.first()).toBeHidden();
  await expect(page.locator('app-passage h2')).toBeInViewport({ ratio: 1 });
  await expect(button(page, 'Show passage')).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(text.first()).toBeVisible();
  await expect(button(page, 'Show passage')).toHaveCount(0);
  await page.setViewportSize({ width: 375, height: 667 });
  await expect(text.first()).toBeHidden();
  await button(page, 'Show passage').focus();
  await page.keyboard.press('Enter');
  await expect(text.first()).toBeVisible();
  await expect(button(page, 'Hide passage')).toBeFocused();
  await page.keyboard.press('Space');
  await expect(text.first()).toBeHidden();
  await answer(page);
  await nextButton(page).tap();
  await expect(heading(page)).toHaveText('Question 2 of 2');
  await expect(text.first()).toBeVisible();
});

test('a double tap on an option never opens the next question', async ({ page }) => {
  for (const gap of [60, 120, 200, 300]) {
    await open(page, [short(1, (p) => `Option ${p}${' and more'.repeat(9)}`), short(2)], [right]);
    // Where "Next question" will appear: find out first, then start again.
    await answer(page);
    const { x, y, width, height } = (await nextButton(page).boundingBox())!;
    const place = [x + width / 2, y + height / 2] as const;
    await open(page, [short(1, (p) => `Option ${p}${' and more'.repeat(9)}`), short(2)], [{ ...right, chosen: 4, answer: 4 }]);
    // Moves the last option to that place. It is the right one.
    await options(page).last().evaluate((e, y) => {
      const { top, height } = e.getBoundingClientRect();
      e.style.translate = `0 ${y - top - height / 2}px`;
    }, place[1]);
    const at = () => page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent?.trim(), place);
    expect(await at()).toMatch(/^Option/);
    await page.waitForTimeout(500);
    const first = page.touchscreen.tap(...place);
    await page.waitForTimeout(gap);
    await Promise.all([first, page.touchscreen.tap(...place)]);
    await expect(nextButton(page)).toBeVisible();
    await settle(page);
    expect(await at(), 'or this test proves nothing').toBe('Next question');
    await page.waitForTimeout(300);
    await expect(heading(page), `${gap} ms`).toHaveText('Question 1 of 2');
    await page.touchscreen.tap(...place);
    await expect(heading(page)).toHaveText('Question 2 of 2');
  }
});

test('nothing gives the answer away before it is saved', async ({ page }) => {
  await open(page, [short(1)], []);
  let reply!: () => void;
  await page.route('**/api/sessions/*/answers', async (route) => {
    await new Promise<void>((resolve) => (reply = resolve));
    await route.fulfill({ json: missed() });
  });
  const before = await page.getByRole('main').innerText();
  await options(page).first().tap();
  await expect(panel(page).locator('.status')).toHaveText('Checking your answer…');
  await expect(page.locator('app-explanation, app-miss-reason, .reason, .verdict')).toHaveCount(0);
  await expect(nextButton(page)).toHaveCount(0);
  await expect.poll(() => page.getByRole('main').innerText()).toBe(`${before}\n\nChecking your answer…`); // after 400 ms
  reply();
  await expect(panel(page).locator('.status')).toHaveText(/^\s*Not correct/);
});

test('the results match the feedback, and after a refresh they leave out the cards', async ({ page }) => {
  const questions = [1, 2, 3, 4].map((n) => short(n));
  const replies = [right, { ...right, card: 'cracked' as const }, { ...right, xp: 50, card: 'mastered' as const }, missed()];
  await open(page, questions, replies);
  for (let i = 0; i < 4; i++) {
    await expect(heading(page)).toHaveText(`Question ${i + 1} of 4`);
    await page.waitForTimeout(450);
    await answer(page);
    await page.waitForTimeout(450);
    await button(page, i < 3 ? 'Next question' : 'See results').tap();
  }
  await expect(heading(page)).toHaveText('You got 3 of 4');
  await expect(heading(page)).toBeFocused();
  await expect(page.locator('app-results span')).toHaveText(['✓', '✓', '✓', '✗']);
  const lines = ['+70 XP', 'Best run: 3 in a row', '1 card cracked', '1 gold card', 'Good work. Most of this is yours already.'];
  await expect(page.locator('app-results p')).toHaveText(lines);
  const fills = await page.locator('app-results span').evaluateAll((all) => all.map((s) => getComputedStyle(s).backgroundColor));
  expect(new Set(fills.slice(0, 3)).size).toBe(1);
  expect(fills[3]).toBe('rgba(0, 0, 0, 0)');
  // One filled control.
  const accent = await page.getByRole('link', { name: 'Back to Today' }).evaluate((a) => getComputedStyle(a).backgroundColor);
  const filled = await page.locator('main :is(a, button)').evaluateAll((all, accent) => all.filter((e) => getComputedStyle(e).backgroundColor === accent).length, accent);
  expect(filled).toBe(1);

  const feedback = Object.fromEntries(questions.map((q, i) => [q.id, replies[i]!]));
  await open(page, questions, [], { feedback, finishedAt: '2027-01-05T00:00:00.000Z' });
  await expect(heading(page)).toHaveText('You got 3 of 4');
  await expect(page.locator('app-results p')).toHaveText(lines.filter((line) => !line.includes('card')));
});

test('each state can be read and fits, in light and dark, at 375 and 1366px, and nothing moves with reduced motion', async ({ page }) => {
  await page.addInitScript(() => {
    const seen = window as unknown as { animations: number };
    seen.animations = 0;
    document.addEventListener('animationstart', () => seen.animations++, true);
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const check = async (name: string) => {
    for (const [colorScheme, width, height] of [['light', 1366, 768], ['dark', 1366, 768], ['dark', 375, 667], ['light', 375, 667]] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      const what = `${name}-${colorScheme}-${width}`;
      await expect(page.locator('html'), what).toHaveAttribute('data-theme', colorScheme);
      const { faint, small, faintBorders } = await measure(page);
      expect.soft({ faint, small, faintBorders }, what).toEqual({ faint: [], small: [], faintBorders: [] });
      expect.soft(await pageFits(page), what).toBe(true);
      await page.screenshot({ path: `test-results/question-page-${what}.png` });
    }
  };
  const next = async (title: string) => {
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: /^(Next question|See results)$/ }).tap();
    await expect(heading(page)).toHaveText(title);
    await page.waitForTimeout(450);
  };
  const gold: Feedback = { ...right, xp: 50, card: 'mastered' };
  await open(page, [plain[0]!, short(2), longestPassage], [gold, missed(), right]);
  await check('before');
  await answer(page);
  await check('right');
  await next('Question 2 of 3');
  await answer(page);
  await check('miss');
  await button(page, 'Explain more').tap();
  await check('explained');
  await next('Question 3 of 3');
  await check('passage');
  await answer(page);
  await check('passage-right');
  await next('You got 2 of 3');
  await check('results');
  expect(await page.evaluate(() => (window as unknown as { animations: number }).animations)).toBe(0);
});
