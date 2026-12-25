import type { Page } from '@playwright/test';

// What the player shows.
export const heading = (page: Page) => page.getByRole('heading', { level: 1 });
export const options = (page: Page) => page.locator('app-question').getByRole('group').getByRole('button');
export const nextButton = (page: Page) => page.getByRole('button', { name: 'Next question' });

/** False if the page scrolls sideways. */
export const pageFits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Every text in `root` whose contrast with what is behind it is below 4.5:1. */
export const faintTexts = (page: Page, root = 'main') =>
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
    const faint: string[] = [];
    let checked = 0;
    const walker = document.createTreeWalker(document.querySelector(root)!, NodeFilter.SHOW_TEXT);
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
  }, root);
