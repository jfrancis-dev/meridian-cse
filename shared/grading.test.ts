import { expect, test } from 'vitest';
import { grade } from './grading.js';

const options = (answer: number) => [1, 2, 3, 4].map((position) => ({ correct: position === answer }));

test('only the position of the correct option is right', () => {
  for (const answer of [1, 2, 3, 4])
    for (const chosen of [1, 2, 3, 4])
      expect(grade(options(answer), chosen)).toEqual({ answer, correct: chosen === answer });
});

test('a question without a correct option is an error, never a wrong answer', () => {
  expect(() => grade(options(0), 1)).toThrow('no correct option');
});
