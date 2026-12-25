// The colours of the app stand in web/src/styles.css only (ARCHITECTURE.md section 9), and all of them can be read.
import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { describe, expect, test } from 'vitest';

const files = readdirSync('web/src', { recursive: true, encoding: 'utf8' })
  .map((file) => posix.join('web/src', file.replaceAll('\\', '/')))
  .filter((file) => /\.(ts|css|html)$/.test(file) && !file.endsWith('.spec.ts'));
const read = (file: string) => readFileSync(file, 'utf8');

const colors = [
  /(?<!&)#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})\b/gi, // not the sign &#123;
  /(?<![\w-])(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/gi,
  /(?<=[\w-]\s*:[^;:{}'"`]*(?<![\w-]))(?:white|black|red|green|blue|yellow|orange|gold|silver|gr[ae]y)(?=\s*(?:[;}!]|$))/gim,
  /(?<=(?:fill|stroke|color)=")(?!none|currentColor|var\()\w+(?=")/gi,
];
const colorsIn = (code: string) => colors.flatMap((color) => code.match(color) ?? []);

test('no colour stands outside styles.css and index.html', () => {
  const allowed = ['web/src/styles.css', 'web/src/index.html'];
  for (const file of [...allowed, 'web/src/app/question/question.ts', 'web/src/lessons/contents.ts']) expect(files).toContain(file);
  expect(files.filter((file) => !allowed.includes(file)).flatMap((file) => colorsIn(read(file)).map((c) => `${file}: ${c}`))).toEqual([]);
});

test.each([
  'color: #123;', 'color: #A1B2C3;', 'fill: #11223344', 'box-shadow: 0 0 1rem rgb(0 0 0 / 0.3);', 'color: rgba(1, 2, 3, 1);',
  'color: hsl(1 2% 3%);', 'color: hwb(1 2% 3%);', 'color: lab(1 2 3);', 'color: lch(1 2 3);', 'color: oklab(1 2 3);', 'color: oklch(1 2 3);',
  'color: color(srgb 1 0 0);', 'color: white;', 'border: 1px solid black;', 'background: White }', 'stroke="black"',
])('that test finds a colour in %s', (code) => expect(colorsIn(code)).toHaveLength(1));

test.each([
  '&#123; &#8226;', 'white-space: nowrap;', '<h1 #heading tabindex="-1">', '<p #card>', 'color: var(--gold);', 'color: inherit;',
  'background: color-mix(in srgb, var(--accent) 14%, transparent);', `text: 'The label is black; it is not white.'`, 'fill="none"',
])('that test allows %s', (code) => expect(colorsIn(code)).toEqual([]));

test('only index.html and theme.ts ask which theme the phone uses', () => {
  expect(files.filter((file) => read(file).includes('prefers-color-scheme')).sort()).toEqual(['web/src/app/theme.ts', 'web/src/index.html']);
});

test('one width divides the layout for a phone from the one for a computer, and it stands in every place', () => {
  const widths = files.flatMap((file) => {
    const conditions = [...(read(file).match(/@(?:media|container)[^{]*/g) ?? []), ...(read(file).match(/matchMedia\([^)]*\)?/g) ?? [])];
    return conditions.filter((condition) => /width|inline-size/.test(condition)).map((condition) => ({ file, condition: condition.trim() }));
  });
  expect(widths.length).toBeGreaterThan(6);
  expect(widths.filter(({ condition }) => !/^@media \(min-width: 48rem\)(?: and \((?:min|max)-height: [\d.]+rem\))?$/.test(condition))).toEqual([]);
});

test('nothing has a gradient or a blurred shadow', () => {
  const found = files.flatMap((file) => {
    const code = read(file);
    const shadows = [...code.matchAll(/(?:box|text)-shadow:\s*([^;]+);/g)].map((m) => m[1]!).filter((s) => !/^(none|0 3px 0 var\(--edge\))$/.test(s));
    return [...(code.match(/gradient\(|drop-shadow\(|blur\(/g) ?? []), ...shadows].map((what) => `${file}: ${what}`);
  });
  expect(found).toEqual([]);
});

/** The colours of one block in styles.css. */
function tokensOf(selector: string): Record<string, string> {
  const block = read('web/src/styles.css').split(`\n${selector} {`)[1]?.split('}')[0] ?? '';
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [m[1]!, m[2]!.toLowerCase()]));
}
const themes = { light: tokensOf(':root'), dark: tokensOf(`:root[data-theme='dark']`) };

const light = (color: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
};

describe.each(Object.entries(themes))('in %s', (theme, tokens) => {
  test('it has every colour', () => {
    expect(Object.keys(tokens).sort()).toEqual([
      'accent', 'card', 'control-line', 'gold', 'ink', 'line', 'muted', 'on-accent', 'page', 'problem', 'right', 'soft-ink',
    ]);
  });

  const pairs = [
    ...['ink', 'soft-ink', 'accent', 'right', 'problem', 'gold'].flatMap((text) => ['page', 'card', 'muted'].map((back) => [text, back, 4.5] as const)),
    ...['accent', 'right', 'gold', 'soft-ink'].map((back) => ['on-accent', back, 4.5] as const),
    ...['page', 'card'].map((back) => ['control-line', back, 3] as const),
  ];
  test.each(pairs)('%s on %s has at least %s:1', (front, back, least) => {
    expect(contrast(tokens[front]!, tokens[back]!)).toBeGreaterThanOrEqual(least);
  });

  test('index.html starts with the same page colour', () => {
    const script = read('web/src/index.html').match(/content = dark \? '(#\w{6})' : '(#\w{6})'/)!;
    expect(script[theme === 'dark' ? 1 : 2]!.toLowerCase()).toBe(tokens['page']);
  });
});

test('the production build loads the whole CSS file before the first paint', () => {
  const { production } = JSON.parse(read('angular.json')).projects.web.architect.build.configurations;
  expect(production.optimization.styles.inlineCritical).toBe(false);
});
