import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { publicQuestion, type PublicQuestion } from '../shared/question.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

const anyOption = (condition: string) =>
  `exists (select 1 from question_options o where o.question_id = q.id and o.${condition})`;

// `spread` makes the 20 questions differ: it takes turns between its values.
const groups = [
  { name: 'bold', where: `q.stem like '%**%' or ${anyOption(`body like '%**%'`)}`, spread: anyOption(`body like '%**%'`) },
  { name: 'line-breaks', where: `q.stem like E'%\\n%'`, spread: 'q.topic_id' },
  { name: 'blanks', where: `q.stem ~ '___'`, spread: `(q.stem ~ '___[^_].*___', q.stem ~ '___\\*\\*|\\*\\*___')` },
  { name: 'passages', where: `s.kind = 'passage'`, spread: 's.id' },
  { name: 'tables', where: `s.kind = 'table'`, spread: 's.id' },
];
type Result = { chosen: number; answer: number } | null;

const questions: Record<string, PublicQuestion[]> = {};
const tables = new Set<string>();

test.beforeAll(async () => {
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  for (const { name, where, spread } of groups) {
    // Only public fields. The options come in reverse, as if the server had shuffled them.
    const { rows } = await db.query(
      `select q.id, q.version, q.topic_id as topic, q.skill_id as skill, q.stem, q.stimulus_id,
         case when s.id is not null then jsonb_build_object('kind', s.kind, 'data', s.data) end as stimulus,
         (select jsonb_agg(jsonb_build_object('position', o.position, 'body', o.body, 'visual', o.visual)
            order by o.position desc) from question_options o where o.question_id = q.id) as options
       from questions q left join stimuli s on s.id = q.stimulus_id
       where (${where}) and coalesce(s.kind, '') not in ('chart', 'figure_series')
       order by row_number() over (partition by ${spread} order by q.slug), q.slug
       limit 20`,
    );
    questions[name] = rows.map((row) => publicQuestion.parse(row));
    if (name === 'tables') rows.forEach((row) => tables.add(row.stimulus_id));
  }
  await db.end();
});

/** Opens the preview page with these questions, without spending a sign-in. */
async function open(page: Page, list: PublicQuestion[], result: (index: number) => Result = () => null) {
  await page.route('**/api/auth/get-session', (route) => route.fulfill({ json: { token: 't' } }));
  await page.route('**/api/me', (route) =>
    route.fulfill({ json: { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 } }),
  );
  await page.route('**/dev/questions.json', (route) =>
    route.fulfill({ json: list.map((question, index) => ({ question, result: result(index) })) }),
  );
  await page.goto('/dev/questions');
  await expect(page.locator('app-question')).toHaveCount(list.length);
}

const shownAs = (text: string) => text.replaceAll('**', '').replace(/_{3,}/g, 'blank');
const pageFits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Every text on the page whose contrast with what is behind it is below 4.5:1. */
const faintTexts = (page: Page) =>
  page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const rgba = (color: string) => {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = color;
      pen.fillRect(0, 0, 1, 1);
      return [...pen.getImageData(0, 0, 1, 1).data];
    };
    const light = (color: number[]) => {
      const [r, g, b] = color.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const faint: string[] = [];
    let checked = 0;
    const walker = document.createTreeWalker(document.querySelector('main')!, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      if (!text) continue;
      checked++;
      const parents: Element[] = [];
      for (let e = walker.currentNode.parentElement; e; e = e.parentElement) parents.push(e);
      const styles = parents.map((e) => getComputedStyle(e));
      const back = styles.map((s) => rgba(s.backgroundColor)).find((c) => c[3] === 255)!;
      const [a, b] = [light(rgba(styles[0]!.color).slice(0, 3)), light(back.slice(0, 3))];
      const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (contrast < 4.5 || styles.some((s) => s.opacity !== '1')) faint.push(`${contrast.toFixed(2)} ${text}`);
    }
    return { checked, faint };
  });

for (const { name } of groups) {
  test(`20 real questions with ${name} show the bank text and fit 375px`, async ({ page }) => {
    const list = questions[name]!;
    expect(list).toHaveLength(20);
    if (name === 'tables') expect(tables.size).toBe(13);
    // Of every four questions: one right, one wrong, two not answered.
    await open(page, list, (i) => [null, { chosen: 1, answer: 1 }, { chosen: 2, answer: 3 }, null][i % 4]!);

    const shown = await page.locator('app-question').evaluateAll((all) =>
      all.map((q) => ({
        stem: q.querySelector('.stem')!.textContent,
        options: [...q.querySelectorAll('button app-rich-text')].map((o) => o.textContent),
        whiteSpace: getComputedStyle(q.querySelector('.stem app-rich-text')!).whiteSpace,
        bold: [...q.querySelectorAll('.bold')].map((b) => b.textContent).join('|'),
        weights: [...q.querySelectorAll('.bold')].map((b) => getComputedStyle(b).fontWeight),
      })),
    );
    list.forEach((question, i) => {
      expect(shown[i]!.stem).toBe(shownAs(question.stem));
      expect(shown[i]!.options).toEqual(question.options.map((o) => shownAs(o.body)));
      expect(shown[i]!.whiteSpace).toBe('pre-line');
      const bold = [question.stem, ...question.options.map((o) => o.body)]
        .flatMap((text) => [...text.matchAll(/\*\*(.+?)\*\*/g)])
        .flatMap((match) => match[1]!.split(/_{3,}/).filter(Boolean));
      expect(shown[i]!.bold).toBe(bold.join('|'));
      expect(shown[i]!.weights.every((weight) => weight === '700')).toBe(true);
    });

    expect(await pageFits(page)).toBe(true);
    const boxes = page.locator('app-data-table');
    if (name === 'tables') await expect(boxes).toHaveCount(20);
    expect(await boxes.evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length)).toBe(0);

    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.waitForTimeout(150); // the border colours take 80 ms to change
      const { checked, faint } = await faintTexts(page);
      expect(checked).toBeGreaterThan(100);
      expect(faint).toEqual([]);
      await page.screenshot({
        path: `test-results/question-${name}-${colorScheme}.png`, fullPage: true, scale: 'css',
      });
    }

    // With the text twice as large, a table may scroll in its box, but the page never does.
    await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
    expect(await pageFits(page)).toBe(true);
  });
}

const options = (page: Page) => page.locator('app-question').first().getByRole('button');
const pressed = (option: Locator) => expect(option).toHaveAttribute('aria-pressed', 'true');

test('a tap shows within 100 ms, sends nothing, and only the first one counts', async ({ page }) => {
  await open(page, questions['tables']!.slice(0, 1));
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await options(page).nth(1).evaluate((button) => {
    const times = window as unknown as { tapped: number; shown: number };
    button.addEventListener('pointerdown', (event) => (times.tapped = event.timeStamp));
    new MutationObserver(() => (times.shown ??= performance.now())).observe(button, { attributeFilter: ['aria-pressed'] });
  });
  await options(page).nth(1).tap();
  await options(page).nth(2).tap({ force: true }); // it is aria-disabled now, and Playwright would wait
  await pressed(options(page).nth(1));
  await expect(options(page).nth(2)).toHaveAttribute('aria-pressed', 'false');
  const delay = await page.evaluate(() => {
    const times = window as unknown as { tapped: number; shown: number };
    return times.shown - times.tapped;
  });
  expect(delay).toBeGreaterThanOrEqual(0);
  expect(delay).toBeLessThan(100);
  expect(requests).toEqual([]);

  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.waitForTimeout(150);
    expect((await faintTexts(page)).faint).toEqual([]);
    await page.screenshot({ path: `test-results/question-pressed-${colorScheme}.png`, fullPage: true });
  }
});

for (const key of ['Enter', 'Space']) {
  test(`works by keyboard, and ${key} chooses`, async ({ page }) => {
    await open(page, questions['blanks']!.slice(0, 1));
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('Tab');
      await expect(options(page).nth(i)).toBeFocused();
      const ring = await options(page).nth(i).evaluate((b) => {
        const { outlineStyle, outlineWidth } = getComputedStyle(b);
        return `${outlineStyle} ${outlineWidth}`;
      });
      expect(ring).toBe('solid 3px');
    }
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press(key);
    await pressed(options(page).nth(2));
    await expect(options(page).nth(2)).toBeFocused();
  });
}

test('a press scales the option, but not with reduced motion', async ({ page }) => {
  const list = questions['bold']!.slice(0, 1);
  const style = () =>
    options(page).first().evaluate((b) => {
      const { transform, transitionDuration } = getComputedStyle(b);
      return { transform, transitionDuration };
    });
  await open(page, list);
  await options(page).first().tap();
  await pressed(options(page).first());
  await expect.poll(async () => (await style()).transform).toBe('matrix(0.98, 0, 0, 0.98, 0, 0)');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await options(page).first().tap();
  await pressed(options(page).first());
  expect(await style()).toEqual({ transform: 'none', transitionDuration: '0s' });
});

test('without questions, the preview page says where they come from', async ({ page }) => {
  await open(page, []);
  await page.unroute('**/dev/questions.json');
  await page.reload();
  await expect(page.getByText('e2e/question.spec.ts')).toBeVisible();
});
