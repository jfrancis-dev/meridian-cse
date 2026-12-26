// The look of every screen: colours, sizes, the theme and how a button sinks. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import type { MistakeCard, MistakeDetail, MistakeList } from '../shared/mistakes.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { heading, measure, nextButton, options, pageFits, path, progress, settle } from './page-checks.js';

const right: Feedback = {
  correct: true, chosen: 1, answer: 1, solution: 'Read each line once more.', trap: 'likely-not-proven', xp: 10, card: null, review: null,
  source: { title: 'The official source', url: 'https://example.com/a', locator: 'Section 2' }, reason: null,
  rationales: { 1: 'One is proven.', 2: 'Two is only likely.', 3: 'Three is not said.', 4: 'Four is too strong.' },
};
const wrong: Feedback = { ...right, correct: false, answer: 2, xp: 0 };
const table = {
  kind: 'table' as const,
  data: { caption: 'Permits', columns: ['Day', 'Jan', 'Feb', 'Mar', 'Apr', 'May'], rows: [['Monday', 12, 40, 1200, 31, 9]] },
};
const passage = { kind: 'passage' as const, data: { title: 'The late permits', paragraphs: ['The first says who filed.', 'The second says when.'] } };
const questionOf = (stimulus: typeof table | typeof passage | null) => ({
  id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem: 'Which one is right?', stimulus,
  options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});
const card = (change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: crypto.randomUUID(), topic: { id: 'logic', name: 'Logic' }, skill: { id: 'x', name: 'Assumptions' }, stem: 'Which one must be true?',
  state: 'learning', streak: 1, dueOn: '2027-01-09', due: false, timesMissed: 2, reason: 'rushed', note: 'Slow down.', notice: 'corrected', ...change,
});
const mistakes = [card(), ...[1, 2, 3].map((timesMissed) => card({ state: 'mastered', streak: 4, dueOn: null, timesMissed }))];
const detail: MistakeDetail = { ...mistakes[0]!, question: questionOf(table), explanation: wrong, canRetry: true };

/** What the server says. A test changes it on the way. */
interface Stub {
  token: string | null;
  me: { status: number; json: unknown };
  quiz: QuizSession;
  /** Answers one tap on an option. */
  answer: () => Promise<{ status?: number; json: unknown }>;
  mistakes: MistakeList;
  /** The lesson that she has begun, and its step. */
  lesson: string;
  step: number;
}
async function stub(page: Page): Promise<Stub> {
  const server: Stub = {
    token: 't',
    me: { status: 200, json: { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 160, streak: { days: 5, longest: 12, rested: 1 } } },
    quiz: { id: crypto.randomUUID(), kind: 'practice', finishedAt: null, feedback: {}, questions: [questionOf(passage), questionOf(table), questionOf(null)] },
    answer: async () => ({ json: right }),
    mistakes: { due: 5, topics: [{ id: 'logic', name: 'Logic', skills: [{ id: 'x', name: 'Assumptions' }] }], mistakes },
    lesson: 'must-be-true',
    step: 0,
  };
  const topic = { id: 'assumptions', name: 'Assumptions', subtest: { id: 's', name: 'Analytical' }, live: 100, attempts: 0, accuracy: null };
  const replies: [string, () => { status?: number; json: unknown }][] = [
    ['/api/auth/get-session', () => ({ json: { token: server.token } })],
    ['/api/me', () => server.me],
    ['/api/today', () => ({ json: { open: { id: server.quiz.id, answered: 1, total: 3 }, due: 5, plan: { size: 20, left: 20, lessonDone: true } } })],
    ['/api/topics', () => ({ json: { topics: [{ ...topic, skills: ['conclusion-must', 'analogy-worker', 'analogy-cause', 'analogy-degree', 'logic-syllogism', 'logic-conditional', 'operations-fraction', 'problems-percent', 'sequence-changing', 'data-percent', 'completion-transition', 'structure-modifier', 'organize-order', 'meaning-context', 'error-agreement', 'reading-inference', 'constitution-president', 'ethics-gifts', 'rights-concepts', 'rights-civil', 'environment-waste'].map((id) => ({ id, live: 10 })) }] } })],
    ['/api/progress', () => ({ json: progress })],
    ['/api/mocks', () => ({ json: { now: '2027-01-05T02:00:00.000Z', open: null, last: { id: 'm-1', correct: 31, total: 50 }, older: [{ id: 'm-0', correct: 88, total: 150, endedOn: '2027-01-03' }], full: true } })],
    ['/api/path', () => ({ json: path })],
    ['/api/lessons', () => ({ json: { lessons: [{ slug: server.lesson, step: server.step, completed: false }] } })],
    ['/api/mistakes', () => ({ json: server.mistakes })],
    ['/api/mistakes/*', () => ({ json: detail })],
    ['/api/sessions', () => ({ json: server.quiz })],
  ];
  for (const [path, reply] of replies) await page.route(`**${path}`, (route) => route.fulfill(reply()));
  await page.route('**/api/lessons/*', (route) => route.fulfill({ status: 204 }));
  await page.route('**/api/sessions/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/finish')) return route.fulfill({ json: { answered: 3, correct: 2 } });
    if (pathname.endsWith('/answers')) return route.fulfill(await server.answer());
    return route.fulfill({ json: server.quiz });
  });
  return server;
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A faster tap at the same place counts as a double tap. */
const look = (page: Page) => page.waitForTimeout(450);

test('every screen can be read and fits, in light and dark, at 375 and 1366px, and at 768px', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  const server = await stub(page);

  /** Goes round, and ends where it began, so that each step of this test starts at 375px in light. */
  const check = async (name: string) => {
    for (const [colorScheme, width, height] of [['light', 768, 1024], ['light', 1366, 768], ['dark', 1366, 768], ['dark', 375, 667], ['light', 375, 667]] as const) {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme });
      const what = `${name}-${colorScheme}-${width}`;
      await expect(page.locator('html'), what).toHaveAttribute('data-theme', colorScheme);
      const { texts, faint, small, faintBorders } = await measure(page);
      expect.soft(texts, what).toBeGreaterThan(1);
      expect.soft({ faint, small, faintBorders }, what).toEqual({ faint: [], small: [], faintBorders: [] });
      expect.soft(await pageFits(page), what).toBe(true);
      expect.soft(await page.evaluate(() => getComputedStyle(document.body).fontSize), what).toBe(width === 375 ? '16px' : '18px');
      await page.screenshot({ path: `test-results/look-${what}.png`, fullPage: true });
    }
  };
  /** The next thing that the keyboard reaches shows it. */
  const showsFocus = async (name: string) => {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const { outlineStyle, outlineWidth } = getComputedStyle(document.activeElement!);
      return `${outlineStyle} ${outlineWidth}`;
    });
    expect.soft(ring, name).toBe('solid 3px');
  };
  const show = async (address: string, title: string, name: string) => {
    await page.goto(address);
    await expect(heading(page)).toHaveText(title);
    await check(name);
    await showsFocus(name);
  };

  server.token = null;
  await show('/', 'Sign in to CSE Coach', 'sign-in');
  server.token = 't';
  const { me } = server;
  server.me = { status: 403, json: { error: 'not_member', requestId: 'abc-123' } };
  await show('/', 'This app is by invitation only', 'not-member');
  server.me = { status: 503, json: { error: 'unavailable', requestId: 'abc-123' } };
  await show('/', 'The app could not load', 'failed');
  server.me = me;

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Your level' })).toBeVisible();
  await expect(button(page, 'Start 5 reviews')).toBeVisible();
  await check('today');
  expect((await measure(page)).borders).toBeGreaterThan(2);
  await show('/settings', 'Settings', 'settings');
  await page.goto('/practice');
  await expect(button(page, 'Assumptions (100\u00a0questions)')).toBeVisible();
  await check('topics');
  await showsFocus('topics');

  // The player: before, pressed, right, wrong, failed, the report form and the results.
  await show(`/practice/${server.quiz.id}`, 'Question 1 of 3', 'player');
  let reply!: () => void;
  server.answer = () => new Promise((resolve) => (reply = () => resolve({ json: right })));
  await options(page).first().tap();
  await expect(options(page).first()).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => typeof reply).toBe('function');
  await check('player-pressed');
  reply();
  await button(page, 'Explain more').tap();
  await page.getByText('Why the other options are wrong').tap();
  await check('player-right');
  await nextButton(page).tap();
  await look(page);
  server.answer = async () => ({ json: wrong });
  await options(page).first().tap();
  await expect(button(page, 'Rushed')).toBeVisible();
  await check('player-wrong');
  await button(page, 'Explain more').tap();
  await expect(page.locator('app-explanation')).toBeVisible();
  await check('player-explained');
  await nextButton(page).tap();
  await look(page);
  server.answer = async () => ({ status: 503, json: { error: 'unavailable', requestId: 'abc-123' } });
  await options(page).first().tap();
  await expect(button(page, 'Try again')).toBeVisible();
  await check('player-failed');
  await button(page, 'Report a problem').tap();
  await expect(button(page, 'Cancel')).toBeVisible();
  await look(page);
  await button(page, 'Send').tap();
  await check('player-report');
  await showsFocus('player-report');
  server.quiz = { ...server.quiz, finishedAt: '2027-01-05T00:00:00.000Z' };
  await show(`/practice/${server.quiz.id}`, 'You got 2 of 3', 'player-results');

  await page.goto('/mistakes');
  await expect(page.getByRole('status')).toHaveText('4 mistakes');
  await check('notebook');
  await showsFocus('notebook');
  await show(`/mistakes/${detail.questionId}`, 'Your mistake', 'mistake');
  await page.goto('/cards');
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await check('cards');
  await showsFocus('cards');
  server.mistakes = { due: 0, topics: [], mistakes: [] };
  await page.goto('/mistakes');
  await expect(page.getByRole('status')).toHaveText('Questions you miss will appear here.');
  await check('notebook-empty');
  await page.goto('/cards');
  await expect(page.getByText('Your gold cards will appear here.')).toBeVisible();
  await check('cards-empty');

  await page.goto('/progress');
  await page.locator('summary').first().tap();
  await expect(button(page, 'Practise this topic').first()).toBeVisible();
  await check('progress');
  await showsFocus('progress');
  await page.goto('/path');
  await expect(page.getByRole('listitem')).toHaveCount(9);
  await check('path');
  await showsFocus('path');
  await page.goto('/mock');
  await expect(button(page, 'Start the mock exam')).toBeVisible();
  await check('mock');
  await showsFocus('mock');

  server.step = 2;
  await page.goto('/lessons');
  await expect(page.getByRole('listitem').filter({ hasText: 'Must it be true?' })).toContainText('Step 3 of 7');
  await check('lessons');
  await showsFocus('lessons');
  await show('/lessons/must-be-true', 'Step 3 of 7', 'lesson-sorter');
  server.step = 3;
  await show('/lessons/must-be-true', 'Step 4 of 7', 'lesson-rule');
  server.quiz = { ...server.quiz, id: crypto.randomUUID(), finishedAt: null };
  server.step = 4;
  await show('/lessons/must-be-true', 'Question 1 of 3', 'lesson-practice');
  server.step = 5;
  await page.goto('/lessons/must-be-true');
  for (const name of ['Make it false', 'Yes, it stands', 'Next idea', 'Make it false', 'No, it falls']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(page.locator('app-argument .fallen')).toHaveCSS('transform', 'none'); // with reduced motion nothing tilts
  await check('lesson-argument');
  await page.goto('/lessons/exact-sentence');
  for (const name of ['A baker makes things out of flour.', 'Test the pairs', 'It does not fit']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(button(page, 'Next pair')).toBeVisible();
  await check('lesson-relation');
  await page.goto('/lessons/draw-it');
  for (const name of [/^Place 1:/, /^Place 2:/, /^Place 3:/, 'Test the conclusions', 'Could be false']) {
    await page.getByRole('button', { name }).tap();
    await look(page);
  }
  await expect(button(page, 'Next conclusion')).toBeVisible();
  await check('lesson-venn');
  await page.goto('/lessons/if-then');
  for (const name of ['Siren: off', 'Gate: open', 'Siren: on', 'Gate: closed', 'Test the rule', 'Gate: closed']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(button(page, 'Next sighting')).toBeVisible();
  await check('lesson-switch');
  await page.goto('/lessons/same-size-pieces');
  for (const name of ['No', 'Next part', '5 pieces']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(page.locator('app-bars [role=status]')).toContainText('✗');
  await check('lesson-bars');
  await page.goto('/lessons/look-at-gaps');
  await button(page, '+16').tap();
  await expect(page.locator('app-gaps [role=status]')).toContainText('✗');
  await look(page);
  await check('lesson-gaps');
  await page.goto('/lessons/who-is-she');
  await button(page, 'Sentence 4').tap();
  await expect(page.locator('app-order [role=status]')).toContainText('✗');
  await look(page);
  await check('lesson-order');
  await page.goto('/lessons/sentence-proves');
  for (const name of ['only two words long,', 'Next part']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(page.locator('app-highlight .marked')).toHaveText(/Marked:/);
  await check('lesson-highlight');
  [server.lesson, server.step] = ['martial-law', 2];
  await page.goto('/lessons/martial-law');
  for (const name of ['No', 'Next part']) {
    await button(page, name).tap();
    await look(page);
  }
  await expect(page.locator('app-scenario .changed .fact')).toHaveText('What happened (changed): Armed rebels took two towns');
  await check('lesson-scenario');
  [server.lesson, server.step] = ['every-person', 9];
  await show('/lessons/every-person', 'Step 10 of 10', 'lesson-sources');
  await expect(page.locator('app-recap a')).toHaveCount(3);
  [server.lesson, server.step] = ['must-be-true', 6];
  await show('/lessons/must-be-true', 'Step 7 of 7', 'lesson-recap');
  await button(page, 'Finish lesson').tap();
  await expect(heading(page)).toHaveText('Lesson finished');
  await check('lesson-finished');
});

/** The value of a colour of styles.css, as the browser reports it. */
const colorOf = (page: Page, token: string) =>
  page.evaluate((token) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = `var(--${token})`;
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }, token);

const tones = {
  correct: 'right', cracked: 'right', mastered: 'gold', levelUp: 'gold', missed: 'soft-ink',
  lessonDone: 'accent', bossBeaten: 'accent', planDone: 'accent', opened: 'accent', mockDone: 'accent',
};
for (const colorScheme of ['light', 'dark'] as const)
  test(`the colour of an effect says what happened, in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await stub(page);
    await page.goto('/dev/effects');
    for (const [kind, token] of Object.entries(tones)) {
      await button(page, kind).tap();
      const effect = page.locator('app-effect-view').locator('.small, .medium, .big');
      await expect(effect, kind).toHaveCSS('border-top-color', await colorOf(page, token));
      await expect(effect, kind).toHaveCSS('box-shadow', 'none');
      if (kind === 'correct') await expect(effect.locator('.points')).toHaveCSS('background-color', await colorOf(page, token));
      const { texts, faint, small } = await measure(page, 'app-effect-view');
      expect(texts, kind).toBeGreaterThan(0);
      expect({ faint, small }, kind).toEqual({ faint: [], small: [] });
      await page.keyboard.press('Escape'); // ends a big one
      await expect(effect).toHaveCount(0, { timeout: 3000 });
    }
  });

const pages = { light: 'rgb(244, 243, 239)', dark: 'rgb(25, 25, 25)' };
const pageColor = (page: Page) => page.evaluate(() => document.body && getComputedStyle(document.body).backgroundColor);
const metas = (page: Page) =>
  page.evaluate(() =>
    ['color-scheme', 'theme-color'].map((name) => document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)!.content.toLowerCase()),
  );
const bars = { light: ['light', '#f4f3ef'], dark: ['dark', '#191919'] };

for (const colorScheme of ['light', 'dark'] as const)
  test(`each theme is there before the app starts, on a phone in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await stub(page);
    await page.goto('/settings');
    const other = colorScheme === 'light' ? 'dark' : 'light';
    for (const [name, theme] of [['Automatic', colorScheme], ['Light', 'light'], ['Dark', 'dark'], ['Automatic', colorScheme]] as const) {
      const radio = page.getByRole('radio', { name });
      await radio.tap();
      await expect(radio).toBeChecked();
      await expect.poll(() => pageColor(page), name).toBe(pages[theme]);
      expect(await metas(page), name).toEqual(bars[theme]);
      expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe(name === 'Automatic' ? null : theme);

      let start!: () => void;
      const started = new Promise<void>((resolve) => (start = resolve));
      await page.route(/\/main[^/]*\.js/, async (route) => {
        await started;
        await route.continue();
      });
      await page.reload({ waitUntil: 'commit' });
      await expect.poll(() => pageColor(page), `${name}, before the app`).toBe(pages[theme]);
      expect(await page.evaluate(() => document.querySelector('app-root')?.childElementCount), 'the app has not started').toBe(0);
      expect(await metas(page), name).toEqual(bars[theme]);
      start();
      await expect(radio).toBeChecked();
      await page.unroute(/\/main[^/]*\.js/);
      expect(await pageColor(page), name).toBe(pages[theme]);
      expect(await metas(page), name).toEqual(bars[theme]);
    }

    // The phone changes while the app is open.
    await page.emulateMedia({ colorScheme: other });
    await expect.poll(() => pageColor(page)).toBe(pages[other]);
    expect(await metas(page)).toEqual(bars[other]);
    await page.getByRole('radio', { name: colorScheme === 'light' ? 'Light' : 'Dark' }).tap();
    await expect.poll(() => pageColor(page)).toBe(pages[colorScheme]);
    await page.emulateMedia({ colorScheme });
    await page.emulateMedia({ colorScheme: other });
    await page.waitForTimeout(100);
    expect(await pageColor(page)).toBe(pages[colorScheme]);
  });

test('the theme switch is one stop for the keyboard, and the arrows choose', async ({ page }) => {
  await stub(page);
  await page.goto('/settings');
  await expect(page.getByRole('group', { name: 'Appearance' }).getByRole('radio')).toHaveCount(3);
  await page.getByRole('radio', { name: '30' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: 'Automatic' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeFocused();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect.poll(() => pageColor(page)).toBe(pages.dark);
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('radio', { name: '30' })).toBeFocused();
});

test('a browser that refuses storage follows the phone, and a choice works until the reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new Error('refused');
      },
    }),
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await stub(page);
  await page.goto('/settings');
  await expect(page.getByRole('radio', { name: 'Light' })).toBeVisible();
  expect(await pageColor(page)).toBe(pages.dark);
  await page.getByRole('radio', { name: 'Light' }).tap();
  await expect.poll(() => pageColor(page)).toBe(pages.light);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Automatic' })).toBeChecked();
  expect(await pageColor(page)).toBe(pages.dark);
  expect(errors).toEqual([]);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const)
  test(`a pressed button sinks and moves nothing around it, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    const server = await stub(page);
    server.answer = async () => ({ json: { ...wrong, chosen: 2, answer: 1 } }); // after a right one, the option moves
    await page.goto(`/practice/${server.quiz.id}`);
    await expect(options(page)).toHaveCount(4);
    await expect(page.locator('app-passage')).toHaveCSS('border-top-left-radius', '16px');
    const targets = [
      [options(page).nth(1), 'control-line', 'accent', () => expect(options(page).nth(1)).toHaveAttribute('aria-pressed', 'true')],
      [button(page, 'Explain more'), 'control-line', 'accent', () => expect(page.locator('app-explanation')).toBeVisible()],
      [nextButton(page), 'accent', 'control-line', () => expect(heading(page)).toHaveText('Question 2 of 3')], // a filled one
    ] as const;
    for (const [target, before, pressed, worked] of targets) {
      await expect(target).toHaveCSS('border-top-left-radius', '12px');
      await expect(target).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)'); // Android's is blue
      await target.scrollIntoViewIfNeeded();
      await settle(page);
      const look = async () => ({
        top: (await target.boundingBox())!.y,
        page: await page.evaluate(() => document.documentElement.scrollHeight),
        around: await target.evaluate((b) =>
          [...document.querySelectorAll('main :is(button, p, h1)')].filter((e) => e !== b).map((e) => e.getBoundingClientRect().top),
        ),
      });
      const all = await look();
      await expect(target).toHaveCSS('border-top-color', await colorOf(page, before));
      const { x, y, width } = (await target.boundingBox())!;
      // Its top edge, which it leaves when it sinks. It moves away before she lets go.
      await page.mouse.move(x + width / 2, y + 1);
      await page.mouse.down();
      await page.waitForTimeout(150);
      const down = await look();
      if (reducedMotion === 'reduce') {
        expect(down.top).toBe(all.top);
        await expect(target).toHaveCSS('border-top-color', await colorOf(page, pressed));
        await expect(target).toHaveCSS('box-shadow', /3px/);
      } else {
        expect(down.top).toBe(all.top + 3);
        await expect(target).toHaveCSS('box-shadow', 'none');
      }
      expect(down.page).toBe(all.page);
      expect(down.around.length).toBeGreaterThan(5);
      expect(down.around).toEqual(all.around);
      await page.mouse.up();
      await worked();
    }
  });

test('the browser test knows the page colours of styles.css', () => {
  const css = readFileSync('web/src/styles.css', 'utf8').toLowerCase();
  expect([...css.matchAll(/--page: (#\w{6})/g)].map((m) => m[1])).toEqual([bars.light[1], bars.dark[1]]);
});
