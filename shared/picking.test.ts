import { expect, test } from 'vitest';
import { weakestSkills, type SkillAnswers } from './picking.js';

const names = (count: number) => Array.from({ length: count }, (_, i) => `skill-${i}`);
const of = (skill: string, correct: number, answers: number): SkillAnswers => ({ skill, correct, answers });

test('missed 1 of 1 comes before never tried, and that before right 1 of 1', () => {
  const skills = ['right', 'new', 'missed'];
  expect(weakestSkills(skills, [of('right', 1, 1), of('missed', 0, 1)], Math.random)).toEqual(['missed', 'new', 'right']);
});

test('the 5 lowest scores, lowest first', () => {
  const answers = [of('a', 9, 10), of('b', 0, 10), of('c', 4, 5), of('d', 3, 10), of('e', 0, 2), of('f', 5, 10), of('g', 10, 10)];
  expect(weakestSkills(answers.map((a) => a.skill), answers, Math.random)).toEqual(['b', 'e', 'd', 'f', 'c']);
});

test('without answers every skill has the same chance, and ties differ between tries', () => {
  const counts = new Map<string, number>();
  for (let i = 0; i < 4000; i++) {
    const weakest = weakestSkills(names(10), [], Math.random);
    expect(new Set(weakest).size).toBe(5);
    for (const skill of weakest) counts.set(skill, (counts.get(skill) ?? 0) + 1);
  }
  // 2000 each on average, with a standard deviation of 32.
  for (const skill of names(10)) expect(Math.abs(counts.get(skill)! - 2000), skill).toBeLessThan(250);
});

test('only the given skills count, and fewer than 5 are all returned', () => {
  expect(weakestSkills(['a', 'b'], [of('hidden', 0, 10), of('b', 0, 1)], Math.random)).toEqual(['b', 'a']);
  expect(weakestSkills([], [of('hidden', 0, 10)], Math.random)).toEqual([]);
});
