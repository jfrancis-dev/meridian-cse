import type { Page } from '@playwright/test';
import type { PathReply, PathTopic } from '../shared/path.js';
import type { Progress } from '../shared/progress.js';

// What the player shows.
export const heading = (page: Page) => page.getByRole('heading', { level: 1 });
export const options = (page: Page) => page.locator('app-question .options').getByRole('button');
export const nextButton = (page: Page) => page.getByRole('button', { name: 'Next question' });

/** What the Progress screen gets: a topic with enough answers, which is the next step, and one with too few. */
export const progress: Progress = {
  answers: 1412,
  next: 'word-analogy',
  subtests: [{
    id: 'analytical', name: 'Analytical Ability',
    topics: [
      {
        id: 'word-analogy', name: 'Word analogy', answers: 60, lately: { of: 20, right: 9, seconds: 42 }, live: 100, missed: true,
        skills: [
          { id: 'analogy-worker', name: 'Workers, tools and what they make', answers: 21, lately: { of: 20, right: 14, seconds: 38 } },
          { id: 'analogy-cause', name: 'Cause and effect', answers: 3, lately: null },
        ],
      },
      { id: 'logic', name: 'Logic', answers: 0, lately: null, live: 100, missed: false, skills: [] },
    ],
  }],
};

const topic = (name: string, change: Partial<PathTopic>): PathTopic => ({
  id: name.toLowerCase().replaceAll(' ', '-'), name, live: 100, answers: 12, boss: 'closed', lesson: null, open: null, ...change,
});
/** What the Path gets: a topic in every state. The next step is to meet a boss. */
export const path: PathReply = {
  next: 'identifying-assumptions-and-drawing-conclusions',
  subtests: [
    {
      id: 'verbal', name: 'Verbal Ability',
      topics: [
        topic('Word meaning', { boss: 'beaten' }),
        topic('Sentence completion', { boss: 'waiting' }),
        topic('Reading comprehension', {}),
        topic('Word problems', { boss: 'none', live: 9 }),
      ],
    },
    {
      id: 'analytical', name: 'Analytical Ability',
      topics: [
        topic('Word analogy', { lesson: { slug: 'exact-sentence', title: 'Make the sentence exact' } }),
        topic('Identifying assumptions and drawing conclusions', { boss: 'ready', answers: 31 }),
        topic('Symbolic logic and abstract reasoning', { boss: 'open', open: { id: 'b-1', answered: 4, total: 10 } }),
        topic('Data interpretation', { boss: 'open', open: { id: 'b-2', answered: 10, total: 10 } }),
        topic('Philippine Constitution', { boss: 'beaten', live: 0 }),
      ],
    },
  ],
};

/** Waits until nothing moves: the result slides in, and the page scrolls smoothly to the options. */
export const settle = (page: Page) =>
  page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => {})));
    for (let last = -1, same = 0; same < 5; ) {
      await new Promise(requestAnimationFrame);
      same = window.scrollY === last ? same + 1 : 0;
      last = window.scrollY;
    }
  });

/** False if the page scrolls sideways. */
export const pageFits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/**
 * Measures `root`: texts below 4.5:1 with what is behind them or below 16px, and borders of what she can tap below 3:1
 * with what is around them.
 */
export const measure = (page: Page, root = 'main') =>
  page.evaluate((root) => {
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
    /** The styles of an element and of everything around it, from the inside out. */
    const stylesOf = (element: Element | null) => {
      const styles: CSSStyleDeclaration[] = [];
      for (let e = element; e; e = e.parentElement) styles.push(getComputedStyle(e));
      return styles;
    };
    const contrast = (color: string, around: CSSStyleDeclaration[]) => {
      const back = around.map((s) => rgba(s.backgroundColor)).find((c) => c[3] === 255)!;
      const [a, b] = [light(rgba(color).slice(0, 3)), light(back.slice(0, 3))];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    const found = { texts: 0, faint: [] as string[], small: [] as string[], borders: 0, faintBorders: [] as string[] };
    const top = document.querySelector(root)!;
    const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      if (!text) continue;
      found.texts++;
      const styles = stylesOf(walker.currentNode.parentElement);
      const seen = contrast(styles[0]!.color, styles);
      if (seen < 4.5 || styles.some((s) => s.opacity !== '1')) found.faint.push(`${seen.toFixed(2)} ${text}`);
      if (parseFloat(styles[0]!.fontSize) < 16) found.small.push(`${styles[0]!.fontSize} ${text}`);
    }
    // Everything she can tap or drag that has a border. A radio is drawn by the browser.
    for (const e of top.querySelectorAll('button, a, summary, .choices label, input:not([type=radio]), select, textarea, [cdkdrag], .cdk-drag')) {
      const [own, ...around] = stylesOf(e);
      if (parseFloat(own!.borderTopWidth) === 0) continue;
      found.borders++;
      const seen = contrast(own!.borderTopColor, around);
      if (seen < 3) found.faintBorders.push(`${seen.toFixed(2)} ${e.textContent!.trim() || e.tagName}`);
    }
    return found;
  }, root);

/** Every text in `root` whose contrast with what is behind it is below 4.5:1. */
export async function faintTexts(page: Page, root = 'main') {
  const { texts, faint } = await measure(page, root);
  return { checked: texts, faint };
}
