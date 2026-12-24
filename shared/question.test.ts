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
  { kind: 'chart', data: { anything: 1 } },
  { kind: 'figure_series', data: { anything: 1 } },
])('a $kind is accepted unchanged', (stimulus) => {
  expect(publicQuestion.parse({ ...question, stimulus }).stimulus).toEqual(stimulus);
});

test('an unknown kind, or a kind with the wrong data, is refused', () => {
  expect(accepts({})).toBe(true);
  expect(accepts({ stimulus: { kind: 'video', data: {} } })).toBe(false);
  expect(accepts({ stimulus: { kind: 'passage', data: { title: 'No paragraphs' } } })).toBe(false);
});

test('there must be 4 options with positions 1 to 4, each used once', () => {
  expect(accepts({ options: [1, 2, 3].map(option) })).toBe(false);
  expect(accepts({ options: [1, 2, 3, 4, 1].map(option) })).toBe(false);
  expect(accepts({ options: [1, 2, 3, 3].map(option) })).toBe(false);
  expect(accepts({ options: [0, 1, 2, 3].map(option) })).toBe(false);
});
