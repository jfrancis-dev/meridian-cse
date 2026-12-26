// Sounds, effects and "My cards" on a phone. Every reply is a stub, so this needs no sign-in.
import { expect, test, type Page } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import type { MistakeCard, MistakeDetail } from '../shared/mistakes.js';
import type { Feedback, QuizSession } from '../shared/quiz.js';
import { faintTexts, heading, nextButton, options, pageFits } from './page-checks.js';

declare global {
  interface Window {
    heard: { contexts: number; notes: number; notesInClick: number; vibrations: number };
    times: { reply: number; effect: number };
    /** How many CSS animations have started. */
    started: number;
    /** What the code itself animated: its class, and how far from its place it started, in px. */
    moved: { name: string; distance: number }[];
  }
}

test.beforeEach(async ({ page }) => {
  const replies = {
    '/api/auth/get-session': { token: 't' },
    '/api/me': { examDate: '2027-03-14', dailyMinutes: 30, daysLeft: 79, xp: 0 },
    '/api/today': { open: null, due: 0, plan: { size: 20, left: 20, lessonDone: true } },
  };
  for (const [path, json] of Object.entries(replies)) await page.route(`**${path}`, (route) => route.fulfill({ json }));
  await page.addInitScript(() => {
    window.heard = { contexts: 0, notes: 0, notesInClick: 0, vibrations: 0 };
    window.AudioContext = class extends AudioContext {
      constructor() {
        super();
        window.heard.contexts++;
      }
      override createOscillator() {
        window.heard.notes++;
        return super.createOscillator();
      }
    };
    navigator.vibrate = () => !!++window.heard.vibrations;
    // The last listener of a click, so the notes until now were made inside it.
    window.addEventListener('click', () => (window.heard.notesInClick = window.heard.notes));
    // Counted as they start, because a small effect moves for only 180 ms.
    window.started = 0;
    document.addEventListener('animationstart', () => window.started++, true);
    window.moved = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...how) {
      const place = this.getBoundingClientRect();
      const animation = animate.apply(this, how);
      const from = this.getBoundingClientRect();
      window.moved.push({ name: this.className, distance: Math.hypot(from.x - place.x, from.y - place.y) });
      return animation;
    };
  });
});
const heard = (page: Page) => page.evaluate(() => window.heard);

const right: Feedback = {
  correct: true, chosen: 1, answer: 1, solution: 'Short.', trap: null, source: null, xp: 10, card: null, review: null, reason: null,
  rationales: { 1: 'One.', 2: 'Two.', 3: 'Three.', 4: 'Four.' },
};
const wrong: Feedback = { ...right, correct: false, answer: 2, xp: 0 };
const review = (streak: number) => ({ dueOn: null, streak, mastered: streak === 4 });

/** Opens a practice in which the answers get these replies. */
async function openPractice(page: Page, ...feedback: Feedback[]) {
  const id = crypto.randomUUID();
  const quiz: QuizSession = {
    id, kind: 'practice', finishedAt: null, feedback: {},
    questions: feedback.map((_, index) => ({
      id: crypto.randomUUID(), version: 1, topic: 'logic', skill: 'x', stem: `Which one is right? (${index + 1})`, stimulus: null,
      options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
    })),
  };
  const replies = [...feedback];
  await page.route('**/api/sessions/**', (route) => {
    const { pathname } = new URL(route.request().url());
    return route.fulfill({ json: pathname.endsWith('/answers') ? replies.shift() : quiz });
  });
  await page.goto(`/practice/${id}`);
  await expect(heading(page)).toHaveText(`Question 1 of ${feedback.length}`);
}

const effect = (page: Page) => page.locator('app-effect-view').locator('.small, .medium, .big');

test('a tap ticks at once, and the effect starts within 100 ms of the reply', async ({ page }) => {
  // The first page of a new browser takes up to 50 ms longer. So one effect shows, and then a new page load is measured:
  // its first effect. A browser that she has just opened can be slower.
  await openPractice(page, right);
  await options(page).first().tap();
  await expect(effect(page)).toHaveText('+10 XP');

  await openPractice(page, right, wrong);
  await page.evaluate(() => {
    window.times = { reply: 0, effect: 0 };
    const send = window.fetch;
    window.fetch = async (...sent) => {
      const reply = await send(...sent);
      if (String(sent[0]).endsWith('/answers')) window.times.reply = performance.now();
      return reply;
    };
    const place = document.querySelector('app-effect-view .place')!;
    new MutationObserver(() => (window.times.effect ||= performance.now())).observe(place, { childList: true });
  });
  // The sound is ready before the tap, because making it ready takes 150 ms and more in a new browser. Nothing plays yet.
  expect(await heard(page)).toEqual({ contexts: 1, notes: 0, notesInClick: 0, vibrations: 0 });
  await options(page).first().tap();
  await expect(effect(page)).toHaveText('+10 XP');
  const { reply, effect: start } = await page.evaluate(() => window.times);
  expect(reply).toBeGreaterThan(0);
  expect(start - reply).toBeLessThan(100);
  expect(await heard(page)).toMatchObject({ contexts: 1, notesInClick: 1, vibrations: 1 });
  await expect(effect(page)).toHaveCount(0, { timeout: 1500 });
});

test('the points fly from the option to their place, but not with reduced motion', async ({ page }) => {
  const flights = () => page.evaluate(() => window.moved.filter(({ name }) => name === 'points').map((m) => m.distance));
  await openPractice(page, right);
  await options(page).last().tap();
  await expect(effect(page)).toHaveText('+10 XP');
  await expect.poll(async () => (await flights())[0] ?? 0).toBeGreaterThan(100);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openPractice(page, right);
  await options(page).last().tap();
  await expect(effect(page)).toHaveText('+10 XP');
  expect(await flights()).toEqual([]);
});

test('the next tap counts while a gold card shows, and by keyboard too', async ({ page }) => {
  const gold: Feedback = { ...right, xp: 50, card: 'mastered', review: review(4) };
  await openPractice(page, gold, gold, wrong);
  await options(page).first().tap();
  await expect(effect(page)).toHaveText('Gold card');
  await nextButton(page).tap();
  await expect(heading(page)).toHaveText('Question 2 of 3');
  await expect(heading(page)).toBeFocused();
  await expect(effect(page)).toHaveCount(0, { timeout: 500 }); // the tap has ended it

  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(effect(page)).toHaveText('Gold card');
  await expect(options(page).first()).toBeFocused();
  for (let i = 0; i < 20 && !(await nextButton(page).evaluate((b) => b === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(heading(page)).toHaveText('Question 3 of 3');
  await options(page).first().tap();
  await expect(effect(page)).toContainText('New card to beat');
  await expect(effect(page)).toContainText('Best run: 2');
});

test('off is silent, also after a refresh, and on ticks again', async ({ page }) => {
  await page.goto('/settings');
  const toggle = page.getByRole('switch', { name: 'Sounds and vibration' });
  await expect(toggle).toHaveText(/On$/);
  await toggle.focus();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveText(/Off$/);
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await page.reload();
  await expect(toggle).toHaveText(/Off$/);
  await openPractice(page, right);
  await options(page).first().tap();
  await expect(effect(page)).toHaveText('+10 XP');
  expect(await heard(page)).toEqual({ contexts: 0, notes: 0, notesInClick: 0, vibrations: 0 });

  await page.goto('/settings');
  await toggle.tap();
  await expect(toggle).toHaveText(/On$/);
  expect(await heard(page)).toMatchObject({ contexts: 1, notes: 1, vibrations: 1 });
  await openPractice(page, right);
  await options(page).first().tap();
  expect(await heard(page)).toMatchObject({ contexts: 1, notesInClick: 1 });
});

test('a browser that refuses sound, vibration and storage changes nothing in the player', async ({ page }) => {
  await page.addInitScript(() => {
    const refuse = () => {
      throw new Error('refused');
    };
    window.AudioContext = class { constructor() { refuse(); } } as unknown as typeof AudioContext;
    navigator.vibrate = refuse;
    Object.defineProperty(window, 'localStorage', { get: refuse });
  });
  await openPractice(page, right);
  await options(page).first().tap();
  await expect(effect(page)).toHaveText('+10 XP');
  await expect(page.locator('app-result-panel .status')).toHaveText('Correct');
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

// On the preview page: the button, the size and what shows.
const kinds = [
  ['correct', 'small', /^\+10 XP$/],
  ['missed', 'small', /New card to beat/],
  ['cracked', 'medium', /^Cracked$/],
  ['mastered', 'big', /^Gold card$/],
  ['levelUp', 'big', /^Level up$/],
  ['lessonDone', 'medium', /^Lesson finished$/],
  ['bossBeaten', 'big', /^Boss beaten$/],
  ['planDone', 'big', /^Today's plan is done$/],
  ['mockDone', 'medium', /^Mock finished$/],
] as const;
const openPreview = async (page: Page) => {
  await page.goto('/dev/effects');
  await expect(heading(page)).toHaveText('Effects preview');
};
const kindButton = (page: Page, kind: string) => page.getByRole('button', { name: kind, exact: true });

test('a control under an effect of each size works the first time, by touch and by keyboard', async ({ page }) => {
  await openPreview(page);
  await page.evaluate(() => {
    const probe = document.createElement('button');
    probe.id = 'probe';
    probe.style.cssText = 'position: fixed; top: 4px; left: 20px; width: 335px; height: 60px';
    probe.textContent = '0';
    probe.addEventListener('click', () => (probe.textContent = String(Number(probe.textContent) + 1)));
    document.body.prepend(probe);
  });
  const probe = page.locator('#probe');
  let count = 0;
  for (const [kind, size] of kinds.filter(([kind]) => ['missed', 'cracked', 'mastered'].includes(kind))) {
    await kindButton(page, kind).tap();
    await expect(effect(page)).toHaveClass(size);
    await page.touchscreen.tap(187, 50); // all three sizes cover this place
    await expect(probe).toHaveText(String(++count), { timeout: 500 });

    await kindButton(page, kind).focus();
    await page.keyboard.press('Enter');
    await expect(effect(page)).toHaveClass(size);
    await expect(kindButton(page, kind)).toBeFocused();
    expect(await pageFits(page)).toBe(true);
    await probe.focus();
    await page.keyboard.press('Enter');
    await expect(probe).toHaveText(String(++count), { timeout: 500 });
  }
});

for (const [colorScheme, reducedMotion] of [['light', 'no-preference'], ['light', 'reduce'], ['dark', 'reduce']] as const)
  test(`every effect fits and ends in ${colorScheme}, motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion });
    await openPreview(page);
    for (const [kind, size, text] of kinds) {
      await page.evaluate(() => (window.started = 0));
      await kindButton(page, kind).tap();
      await expect(effect(page), kind).toHaveClass(size);
      const start = Date.now();
      await expect(effect(page), kind).toHaveText(text);
      await expect(effect(page).locator('svg')).toBeVisible();
      if (reducedMotion === 'no-preference') await expect.poll(() => page.evaluate(() => window.started), kind).toBeGreaterThan(0);
      else {
        expect(await page.evaluate(() => window.started + document.getAnimations().length), kind).toBe(0);
        const { checked, faint } = await faintTexts(page, 'app-effect-view');
        expect(checked).toBeGreaterThan(0);
        expect(faint).toEqual([]);
        const box = (await effect(page).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(375);
        expect(box.y + box.height).toBeLessThan(667 / 2);
      }
      expect(await pageFits(page)).toBe(true);
      await page.screenshot({ path: `test-results/effect-${kind}-${colorScheme}-${reducedMotion}.png` });
      await expect(effect(page), kind).toHaveCount(0, { timeout: 4000 });
      const lasted = Date.now() - start;
      if (size === 'big') expect(lasted, kind).toBeGreaterThan(1500);
      else expect(lasted, kind).toBeLessThan(1500);
    }
  });

const card = (n: number, change: Partial<MistakeCard> = {}): MistakeCard => ({
  questionId: `00000000-0000-4000-8000-00000000000${n}`, topic: { id: 'logic', name: 'Logic' }, skill: { id: 'x', name: 'Assumptions' },
  stem: 'Which one must be true if the statement holds? '.repeat(n).trim(), state: 'mastered', streak: 4, dueOn: null, due: false,
  timesMissed: n, reason: null, note: null, notice: null, ...change,
});

for (const colorScheme of ['light', 'dark'] as const)
  test(`"My cards" shows three kinds of gold cards at 375px in ${colorScheme}, and each opens its review`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    const mistakes = [card(1), card(2), card(3), card(4, { state: 'learning', streak: 1 })];
    const detail: MistakeDetail = {
      ...mistakes[2]!, canRetry: true,
      explanation: { ...right, trap: null, source: null },
      question: {
        id: mistakes[2]!.questionId, version: 1, topic: 'logic', skill: 'x', stem: mistakes[2]!.stem, stimulus: null,
        options: ([1, 2, 3, 4] as const).map((position) => ({ position, body: `Option ${position}`, visual: null })),
      },
    };
    await page.route('**/api/mistakes', (route) => route.fulfill({ json: { due: 0, topics: [], mistakes } }));
    await page.route('**/api/mistakes/*', (route) => route.fulfill({ json: detail }));
    await page.goto('/');
    await page.getByRole('link', { name: 'My cards' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('main > [role=status]')).toHaveText('New 0 · Cracked 1 · Cracked twice 0 · Nearly broken 0');
    const cards = page.getByRole('listitem').getByRole('link');
    await expect(cards.locator('.missed')).toHaveText(['★★★ Missed 3 times', '★★ Missed 2 times', '★ Missed 1 time']);
    const borders = await cards.evaluateAll((all) => all.map((a) => getComputedStyle(a).borderTopWidth));
    expect(new Set(borders).size).toBe(3);
    const { checked, faint } = await faintTexts(page);
    expect(checked).toBeGreaterThan(10);
    expect(faint).toEqual([]);
    expect(await pageFits(page)).toBe(true);
    await page.screenshot({ path: `test-results/my-cards-${colorScheme}.png`, fullPage: true });
    await cards.first().tap();
    await expect(page).toHaveURL(new RegExp(`/mistakes/${mistakes[2]!.questionId}$`));
    await expect(page.locator('app-question')).toBeVisible();
  });

test('the effects use nothing else of the module "rewards", so either can be left out', () => {
  const folder = 'web/src/app/rewards/effects';
  const outside = readdirSync(folder).flatMap((file) =>
    [...readFileSync(`${folder}/${file}`, 'utf8').matchAll(/(?:from|import\()\s*'(\.\.\/(?!\.\.\/).*)'/g)].map((m) => `${file}: ${m[1]}`),
  );
  expect(readdirSync(folder).length).toBeGreaterThan(5);
  expect(outside).toEqual([]);
});
