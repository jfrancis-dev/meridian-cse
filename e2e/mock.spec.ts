// The mock exam: only what needs a real browser. Answers without a connection, what the bar at the bottom covers, and double taps.
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import type { DraftChanges, MockAnswers, MockResult, MockState } from '../shared/mock.js';
import { publicQuestion, type PublicQuestion } from '../shared/question.js';
import { heading, measure, options, pageFits, settle } from './page-checks.js';

process.loadEnvFile('.env.development.local');
const { NEON_BRANCH, E2E_PASSWORD, OWNER_DATABASE_URL } = process.env;
if (NEON_BRANCH !== 'development') throw new Error('Browser tests use the development branch only.');

const owner = new pg.Client({ connectionString: OWNER_DATABASE_URL });
test.beforeAll(() => owner.connect());
test.afterAll(() => owner.end());

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** A faster tap at the same place counts as a double tap. */
const look = (page: Page) => page.waitForTimeout(450);

test('answers given without a connection survive a closed tab, and count at the end', async ({ page, context }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  // The password goes in as an argument, because a failed `fill` would print it.
  const signIn = () =>
    page.evaluate(
      async (body) =>
        (await fetch('/api/auth/sign-in/email', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
        })).status,
      { email: 'member@example.com', password: E2E_PASSWORD! },
    );
  let status = await signIn();
  if (status === 429) {
    await page.waitForTimeout(10_000);
    status = await signIn();
  }
  expect(status).toBe(204);

  let mine: string | null = null;
  try {
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/api/mocks')) mine = request.postDataJSON().id;
    });
    await page.goto('/mock');
    const started = page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/api/mocks'));
    await button(page, 'Start the mock exam').tap();
    const { id, questions } = (await (await started).json()) as MockState;
    expect(id, 'the test account has an open mock from somewhere else').toBe(mine);
    await expect(heading(page)).toHaveText('Question 1 of 50');

    const picked: { id: string; position: number }[] = [];
    const answer = async (on: Page, number: number, place: number) => {
      await expect(heading(on)).toHaveText(`Question ${number} of 50`);
      await options(on).nth(place).tap();
      await expect(options(on).nth(place)).toHaveAttribute('aria-pressed', 'true');
      const { id, options: all } = questions[number - 1]!;
      picked[number - 1] = { id, position: all[place]!.position };
    };
    const saved = page.waitForResponse((r) => r.url().endsWith('/draft'));
    await answer(page, 1, 0);
    await saved;
    await answer(page, 1, 2); // she changes it
    await button(page, 'Next').tap();
    await answer(page, 2, 1);
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('mock:')).length)).toBe(0);

    await context.setOffline(true);
    await button(page, 'Next').tap();
    await answer(page, 3, 3);
    await expect(page.getByText('Not saved yet. Kept on this device.')).toBeVisible();
    await button(page, 'Next').tap();
    await answer(page, 4, 0);
    await page.close();
    await context.setOffline(false);

    const again = await context.newPage();
    const arrived = again.waitForResponse((r) => r.url().endsWith('/draft'));
    await again.goto(`/mock/${id}?q=${questions[3]!.id}`);
    await expect(heading(again)).toHaveText('Question 4 of 50');
    await expect(options(again).nth(0)).toHaveAttribute('aria-pressed', 'true');
    expect((await arrived).status()).toBe(204);
    await button(again, 'All questions').tap();
    await expect(again.getByText('4 of 50 answered, 0 flagged')).toBeVisible();
    await look(again);
    await button(again, 'Finish the exam').tap();
    await look(again);
    await button(again, 'Finish and see my score').tap();
    const { rows } = await owner.query<{ correct: number }>(
      `select count(*)::int as correct from public.question_options o join unnest($1::uuid[], $2::int[]) p(id, position)
         on o.question_id = p.id and o.position = p.position where o.is_correct`,
      [picked.map((p) => p.id), picked.map((p) => p.position)],
    );
    await expect(heading(again)).toHaveText(`You got ${rows[0]!.correct} of 50`, { timeout: 30_000 });
    await expect(again.getByText('46 were blank.')).toBeVisible();
    await expect(again.getByText('after the end')).toHaveCount(0);
  } finally {
    // Only this mock, and what comes from it alone.
    const elsewhere = `(select 1 from learner.attempts a where a.user_id = x.user_id and a.question_id::text = %s and a.session_id <> $1)`;
    const here = elsewhere.replace('<>', '=');
    for (const [table, question] of [['mistake_changes', 'x.question_id::text'], ['mistakes', 'x.question_id::text'], ['xp_events', `split_part(x.ref, ':', 1)`]] as const)
      await owner.query(
        `delete from learner.${table} x where exists ${here.replace('%s', question)} and not exists ${elsewhere.replace('%s', question)}`, [mine],
      );
    await owner.query(`delete from learner.xp_events where kind = 'mock' and ref = $1::text`, [mine]);
    await owner.query('delete from learner.attempts where session_id = $1', [mine]);
    await owner.query('delete from learner.sessions where id = $1', [mine]);
  }
});

const result: MockResult = {
  answered: 46, correct: 31, total: 50, xp: 430, minutes: { used: 58, of: 63 },
  subtests: ['Verbal Ability', 'Numerical Ability', 'Analytical Ability', 'General Information'].map((name, i) => ({ id: `s-${i}`, name, correct: 8, total: i < 2 ? 13 : 12 })),
};

/** Opens a mock with these questions, on a server that says nothing about right or wrong. */
async function stub(page: Page, questions: PublicQuestion[], answered = 0) {
  const now = new Date();
  const state: MockState = {
    id: crypto.randomUUID(), now: now.toISOString(), deadline: new Date(now.getTime() + (questions.length === 150 ? 190 : 63) * 60_000).toISOString(), questions, result: null,
    draft: Object.fromEntries(questions.slice(0, answered).map(({ id }, i) => [id, { chosen: 1, flagged: i % 5 === 0, ms: 1, at: now.toISOString() }])),
  };
  const server = { state, fails: false, saves: [] as DraftChanges['changes'][], finished: 0 };
  const json = {
    '/api/auth/get-session': { token: 't' }, '/api/today': { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } },
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
  };
  for (const [path, reply] of Object.entries(json)) await page.route(`**${path}`, (route) => route.fulfill({ json: reply }));
  await page.route('**/api/mocks/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/finish')) {
      server.finished++;
      return route.fulfill({ json: result });
    }
    if (!pathname.endsWith('/draft')) return route.fulfill({ json: { ...state, now: new Date().toISOString() } });
    if (server.fails) return route.fulfill({ status: 503, json: { error: 'unavailable', requestId: 'r-1' } });
    server.saves.push(route.request().postDataJSON().changes);
    return route.fulfill({ status: 204 });
  });
  return server;
}
const plain = (n: number): PublicQuestion => ({
  id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem: `Which one is right? (${n})`, stimulus: null,
  options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
});

test('nothing is covered or cut in any view, at every size, and a save that fails moves nothing', async ({ page }) => {
  test.setTimeout(300_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Real questions: the longest passage, the widest table, a chart and a row of figures.
  const hardest = async (where: string) => {
    const { rows } = await owner.query(
      `select q.id, q.version, q.topic_id as topic, q.skill_id as skill, q.stem, jsonb_build_object('kind', s.kind, 'data', s.data) as stimulus,
         (select jsonb_agg(jsonb_build_object('position', o.position, 'body', o.body, 'visual', o.visual) order by o.position)
            from public.question_options o where o.question_id = q.id) as options
       from public.questions q join public.stimuli s on s.id = q.stimulus_id where q.status in ('checked', 'verified') and ${where} limit 1`,
    );
    return publicQuestion.parse(rows[0]);
  };
  const real = [
    await hardest(`s.kind = 'passage' order by length(s.data::text) desc, q.slug`),
    await hardest(`s.kind = 'table' order by jsonb_array_length(s.data->'columns') desc, length(s.data::text) desc, q.slug`),
    await hardest(`s.kind = 'chart' order by length(s.data::text) desc, q.slug`),
    await hardest(`s.kind = 'figure_series' order by q.slug`),
  ];
  const server = await stub(page, [...real, ...Array.from({ length: 146 }, (_, i) => plain(i + 5))], 146);
  // After the end: the passage and the chart are misses, the last four are blank, and one miss has long reasons.
  const answers: MockAnswers = {
    questions: server.state.questions,
    solved: Object.fromEntries(server.state.questions.map(({ id }, i) => {
      const chosen = i >= 146 ? null : i % 2 === 0 ? 1 : 2;
      const why = 'This option says more than the passage does, so it does not have to be true. '.repeat(i < 4 ? 4 : 1);
      return [id, { number: i + 1, correct: chosen === 2, chosen, answer: 2, rationales: { 1: why, 2: why, 3: why, 4: why }, solution: why, trap: null, source: null }];
    })),
  };
  await page.route('**/api/mocks/*/answers', (route) => route.fulfill({ json: answers }));
  const names = ['passage', 'table', 'chart', 'figures'];

  /** What is still behind the bar, or above the top, after the keyboard has reached it. What is higher than the room starts at the top. */
  const covered = (what = 'app-question :is(.options button, .flag)') =>
    page.locator(what).evaluateAll((all) =>
      all.flatMap((e) => {
        (e as HTMLElement).focus();
        const [{ top, bottom, height }, bar] = [e.getBoundingClientRect(), document.querySelector('.steps')!.getBoundingClientRect().top];
        return height > bar || (top >= -1 && bottom <= bar + 1) ? [] : [`${e.textContent!.trim()}: ${Math.round(top)} to ${Math.round(bottom)}, bar at ${Math.round(bar)}`];
      }));
  const places = () =>
    page.locator('main :is(a, button), .clock').evaluateAll((all) => all.map((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return [x, y, width, height].map(Math.round).join(' ');
    }));

  for (const [width, height, size, themes] of [
    [375, 667, 100, ['light', 'dark']], [844, 390, 100, ['light', 'dark']], [768, 1024, 100, ['light', 'dark']], [1366, 768, 100, ['light', 'dark']], [375, 667, 200, ['light']],
  ] as const) {
    await page.setViewportSize({ width, height });
    const at = `${width}x${height}-${size}`;
    const open = async (place: string, title: string) => {
      await page.goto(`/mock/${server.state.id}?q=${place}`);
      await expect(heading(page)).toHaveText(title);
      if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
      await settle(page);
    };
    const check = async (name: string) => {
      for (const colorScheme of themes) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        const { faint, small, faintBorders } = await measure(page);
        expect.soft({ faint, small, faintBorders }, `${name} ${at}`).toEqual({ faint: [], small: [], faintBorders: [] });
        await page.screenshot({ path: `test-results/mock-${name}-${at}-${colorScheme}.png` });
        await page.screenshot({ path: `test-results/mock-${name}-${at}-${colorScheme}-full.png`, fullPage: true });
      }
      expect.soft(await pageFits(page), `${name} ${at}`).toBe(true);
    };

    for (const [i, name] of names.entries()) {
      await open(real[i]!.id, `Question ${i + 1} of 150`);
      await check(name);
      // The end of what she must read comes clear of the bar too.
      const end = await page.locator('.stimulus').evaluate((e) => {
        document.documentElement.scrollTop += e.getBoundingClientRect().bottom - document.querySelector('.steps')!.getBoundingClientRect().top;
        return e.getBoundingClientRect().bottom - document.querySelector('.steps')!.getBoundingClientRect().top;
      });
      expect.soft(end, `${name} ${at}`).toBeLessThanOrEqual(1);
      expect.soft(await covered(), `${name} ${at}`).toEqual([]);
    }

    await open(server.state.questions[149]!.id, 'Question 150 of 150');
    await expect(button(page, 'Check and finish')).toBeInViewport({ ratio: 1 });
    await options(page).nth(1).focus(); // or the tap would scroll it into view
    await settle(page);
    const before = await places();
    server.fails = true;
    await options(page).nth(1).tap();
    await expect(page.getByText('Not saved yet. Kept on this device.')).toBeVisible();
    await settle(page);
    expect.soft(await places(), at).toEqual(before);
    if (size === 100 && width === 375) await check('not-saved');
    // The clock gets shorter, and the top row stays.
    await page.locator('.clock').evaluate((e) => (e.lastChild!.textContent = '9 min'));
    expect.soft(await places(), at).toEqual(before);
    server.fails = false;
    await expect(page.getByText('Not saved yet. Kept on this device.')).toHaveCount(0);
    expect.soft(await places(), at).toEqual(before);

    await open('all', 'All questions');
    await expect(page.getByRole('listitem')).toHaveCount(150);
    await expect(button(page, 'Finish the exam')).toBeInViewport({ ratio: 1 });
    expect.soft(await covered('ol button'), at).toEqual([]);
    await page.evaluate(() => (document.documentElement.scrollTop = 0));
    await expect(button(page, 'Question 6, answered, flagged')).toBeAttached();
    const tooSmall = await page.locator('ol button').evaluateAll((all) =>
      all.filter((e) => e.clientWidth < 44 || e.clientHeight < 44 || e.scrollWidth > e.clientWidth).map((e) => e.textContent!.trim()));
    expect.soft(tooSmall, at).toEqual([]);
    await check('all');
    await open('finish', 'Finish now?');
    await check('finish');
    await button(page, 'Finish and see my score').tap();
    await expect(heading(page)).toHaveText('You got 31 of 50');
    await check('result');

    const review = async (query: string, title: string) => {
      await page.goto(`/mock/${server.state.id}/answers${query}`);
      await expect(heading(page)).toHaveText(title);
      if (size !== 100) await page.addStyleTag({ content: `:root { font-size: ${size}% !important; }` });
      await settle(page);
    };
    await review('?show=all', 'Your answers');
    await expect(page.getByRole('listitem')).toHaveCount(150);
    await check('answers');
    for (const [name, i, last] of [['miss-passage', 0, 'Next'], ['miss-chart', 2, 'Next'], ['blank', 149, 'Back to the list']] as const) {
      await review(`?show=all&q=${server.state.questions[i]!.id}`, `Question ${i + 1}`);
      await expect(page.locator('app-question')).toHaveCount(1);
      await expect(button(page, last)).toBeInViewport({ ratio: 1 });
      await check(name);
      expect.soft(await covered('main :is(.halves a, .halves summary, .options button)'), `${name} ${at}`).toEqual([]);
    }
  }
});

for (const gap of [60, 200])
  test(`a double tap never finishes, with ${gap} ms between the taps`, async ({ page }) => {
    const server = await stub(page, Array.from({ length: 12 }, (_, i) => plain(i + 1)));
    const twice = async (name: string) => {
      const target = button(page, name);
      await target.scrollIntoViewIfNeeded();
      const { x, y, width, height } = (await target.boundingBox())!;
      await page.waitForTimeout(500); // apart from the tap before
      const first = page.touchscreen.tap(x + width / 2, y + height / 2);
      await page.waitForTimeout(gap);
      await Promise.all([first, page.touchscreen.tap(x + width / 2, y + height / 2)]);
      await look(page);
    };
    await page.goto(`/mock/${server.state.id}?q=${server.state.questions[11]!.id}`);
    await expect(heading(page)).toHaveText('Question 12 of 12');
    await twice('Check and finish');
    await expect(heading(page)).toHaveText('All questions');
    await twice('Finish the exam');
    await expect(heading(page)).toHaveText('Finish now?');
    expect(server.finished).toBe(0);
    await button(page, 'Finish and see my score').tap();
    await expect(heading(page)).toHaveText('You got 31 of 50');
    expect(server.finished).toBe(1);
  });
