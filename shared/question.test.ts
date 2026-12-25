import { expect, test } from 'vitest';
import { publicQuestion } from './question.js';

const option = (position: number) => ({ position, body: `Option ${position}`, visual: null });
const question = {
  id: 'bb03fe80-771a-4c06-9376-3027903cb441',
  version: 1,
  topic: 'logic',
  skill: 'logic.syllogism',
  stem: 'Which one follows?',
  stimulus: null,
  options: [3, 1, 4, 2].map(option),
};
const figure = { dot: 'top-left', bars: 1 };
const series = { renderer: 'dot-and-bars', figures: [figure, { dot: 'bottom-right', bars: 6 }, { dot: 'top-right', bars: 2 }] };
const chart = {
  type: 'bar', caption: 'Members of a club.', xLabel: 'Year', yLabel: 'Change (%)', unit: '%', labels: ['2024', '2025'],
  series: [{ name: 'Members', values: [20, -25] }],
};
const accepts = (change: object) => publicQuestion.safeParse({ ...question, ...change }).success;

test('fields that reveal the answer are dropped, also inside the options', () => {
  const secrets = { is_correct: true, rationale: 'r', solution: 's', trap: 't', source: { title: 'x' } };
  const parsed = publicQuestion.parse({
    ...question,
    ...secrets,
    options: question.options.map((o) => ({ ...o, ...secrets })),
  });
  expect(parsed).toEqual(question);
});

test.each([
  { kind: 'passage', data: { title: 'A title', paragraphs: ['One.', 'Two.'] } },
  { kind: 'table', data: { caption: 'Trips', columns: ['Van', 'Trips'], rows: [['A', 24], ['B', 7.5]] } },
  { kind: 'chart', data: chart },
  { kind: 'figure_series', data: series },
])('a $kind is accepted unchanged', (stimulus) => {
  expect(publicQuestion.parse({ ...question, stimulus }).stimulus).toEqual(stimulus);
});

test('an unknown kind, or a kind with the wrong data, is refused', () => {
  expect(accepts({})).toBe(true);
  expect(accepts({ stimulus: { kind: 'video', data: {} } })).toBe(false);
  expect(accepts({ stimulus: { kind: 'passage', data: { title: 'No paragraphs' } } })).toBe(false);
});

test('a figure series drops every field that could state its pattern', () => {
  const secrets = { alt: 'The dot moves clockwise.', next: figure };
  const parsed = publicQuestion.parse({
    ...question,
    stimulus: { kind: 'figure_series', data: { ...series, ...secrets, figures: series.figures.map((f) => ({ ...f, ...secrets })) } },
    options: question.options.map((o) => ({ ...o, visual: { ...figure, ...secrets } })),
  });
  expect(parsed.stimulus).toEqual({ kind: 'figure_series', data: series });
  expect(parsed.options).toEqual(question.options.map((o) => ({ ...o, visual: figure })));
});

test.each([{ dot: 'middle', bars: 1 }, { dot: 'top-left', bars: 0 }, { dot: 'top-left', bars: 7 }, { dot: 'top-left', bars: 1.5 }, {}])(
  'the figure %j is refused, in the row and in an option',
  (wrong) => {
    const figures = [figure, figure, wrong];
    expect(accepts({ stimulus: { kind: 'figure_series', data: { ...series, figures } } })).toBe(false);
    expect(accepts({ options: question.options.map((o) => ({ ...o, visual: wrong })) })).toBe(false);
  },
);

test('a row has 3 to 5 figures, and a renderer that the app knows', () => {
  const row = (length: number, renderer = 'dot-and-bars') =>
    accepts({ stimulus: { kind: 'figure_series', data: { renderer, figures: Array(length).fill(figure) } } });
  expect([2, 3, 4, 5, 6].map((length) => row(length))).toEqual([false, true, true, true, false]);
  expect(row(3, 'arrows')).toBe(false);
});

test('a chart drops every field that could state the answer, also inside a series', () => {
  const secrets = { alt: 'The bar for 2025 is the lowest.', highest: 20 };
  const data = { ...chart, ...secrets, series: chart.series.map((one) => ({ ...one, ...secrets })) };
  expect(publicQuestion.parse({ ...question, stimulus: { kind: 'chart', data } }).stimulus).toEqual({ kind: 'chart', data: chart });
});

/** A chart with this many labels and series. */
const chartOf = (type: string, labels: number, series: number, value = 5) => ({
  ...chart, type, labels: Array(labels).fill('A'), series: Array(series).fill({ name: 'S', values: Array(labels).fill(value) }),
});
test.each([
  ['5 bars in 2 series', chartOf('bar', 5, 2), true],
  ['6 bars in 2 series', chartOf('bar', 6, 2), false],
  ['7 bars', chartOf('bar', 7, 1), true],
  ['8 bars', chartOf('bar', 8, 1), false],
  ['7 points in 2 series', chartOf('line', 7, 2), true],
  ['3 series', chartOf('line', 3, 3), false],
  ['no series', chartOf('line', 3, 0), false],
  ['one label', chartOf('line', 1, 1), false],
  ['all values 0', chartOf('bar', 3, 1, 0), true],
  ['5 slices', chartOf('pie', 5, 1), true],
  ['6 slices', chartOf('pie', 6, 1), false],
  ['a pie with 2 series', chartOf('pie', 3, 2), false],
  ['a slice of 0', { ...chartOf('pie', 3, 1), series: [{ name: 'S', values: [5, 0, 5] }] }, false],
  ['a slice below 0', chartOf('pie', 3, 1, -5), false],
  ['a value too few', { ...chart, series: [{ name: 'S', values: [1] }] }, false],
  ['a value too many', { ...chart, series: [{ name: 'S', values: [1, 2, 3] }] }, false],
  ['a missing value', { ...chart, series: [{ name: 'S', values: [1, null] }] }, false],
  ['an unknown type', chartOf('radar', 3, 1), false],
])('a chart with %s: %#', (_, data, fits) => {
  expect(accepts({ stimulus: { kind: 'chart', data } })).toBe(fits);
});

test('there must be 4 options with positions 1 to 4, each used once', () => {
  expect(accepts({ options: [1, 2, 3].map(option) })).toBe(false);
  expect(accepts({ options: [1, 2, 3, 4, 1].map(option) })).toBe(false);
  expect(accepts({ options: [1, 2, 3, 3].map(option) })).toBe(false);
  expect(accepts({ options: [0, 1, 2, 3].map(option) })).toBe(false);
});
