// The end of a practice: dots, XP, the best run, cards and one sentence.
import { TestBed } from '@angular/core/testing';
import type { PublicQuestion } from '../../../../shared/question';
import type { Feedback, SubtestResult } from '../../../../shared/quiz';
import { Results } from './results';

/** One letter per question: r is right (10 XP), w is wrong, and - has no answer. */
async function show(answers: string, cards: { cracked: number; gold: number } | null = null, subtests?: SubtestResult[]) {
  const questions = [...answers].map((_, i): PublicQuestion => ({
    id: `q-${i}`, version: 1, topic: 'logic', skill: 'x', stem: 'Stem', stimulus: null, options: [],
  }));
  const feedback: Record<string, Feedback> = {};
  [...answers].forEach((answer, i) => {
    if (answer === '-') return;
    const correct = answer === 'r';
    feedback[`q-${i}`] = {
      correct, chosen: 1, answer: correct ? 1 : 2, solution: '', trap: null, source: null, xp: correct ? 10 : 0,
      card: null, review: null, reason: null, rationales: {},
    };
  });
  const fixture = TestBed.createComponent(Results);
  for (const [name, value] of Object.entries({ questions, feedback, cards, subtests })) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  const element = fixture.nativeElement as HTMLElement;
  const dots = [...element.querySelectorAll<HTMLElement>('.dots span')];
  return { dots, lines: [...element.querySelectorAll('p')].map((p) => p.textContent!.trim()) };
}

const [all, most, few] = [
  'All correct. That was strong work.', 'Good work. Most of this is yours already.', 'Every miss is now a card you can beat.',
];

test('a dot for each question, in order: right, wrong or not answered', async () => {
  const { dots } = await show('rw-r');
  expect(dots.map((dot) => dot.textContent)).toEqual(['✓', '✗', '', '✓']);
  expect(dots.map((dot) => dot.classList.contains('right'))).toEqual([true, false, false, true]);
  expect(dots.map((dot) => dot.style.animationDelay)).toEqual(['0ms', '80ms', '160ms', '240ms']);
});

test('50 dots have all appeared after about a second', async () => {
  const { dots } = await show('r'.repeat(50));
  expect(dots).toHaveLength(50);
  expect(dots.at(-1)!.style.animationDelay).toBe('980ms');
});

test.each([
  ['rrwrrrrrrw', { cracked: 0, gold: 0 }, ['+80 XP', 'Best run: 6 in a row', most]],
  ['rrrrrrrwww', null, ['+70 XP', 'Best run: 7 in a row', most]],
  ['rwrwrwrwrw', null, ['+50 XP', few]],
  ['r', { cracked: 1, gold: 0 }, ['+10 XP', '1 card cracked', all]],
  ['rr', { cracked: 2, gold: 1 }, ['+20 XP', 'Best run: 2 in a row', '2 cards cracked', '1 gold card', all]],
  ['rr', { cracked: 0, gold: 2 }, ['+20 XP', 'Best run: 2 in a row', '2 gold cards', all]],
  ['ww', { cracked: 0, gold: 0 }, [few]],
  ['rr--', null, ['+20 XP', 'Best run: 2 in a row', all]],
  ['--', null, []],
])('%s with the cards %j says what it brought', async (answers, cards, lines) => {
  expect((await show(answers, cards)).lines).toEqual(lines);
});

test('the starting test adds "x of y" for each subtest, in the order of the server, and no percentage', async () => {
  const subtests = ['Verbal', 'Analytical', 'Numerical', 'General'].map((name, i) => ({ id: name, name, answered: 10, correct: 7 - i }));
  const { lines } = await show('rw', null, subtests);
  expect(lines).toEqual([
    '+10 XP', few, 'Verbal: 7 of 10', 'Analytical: 6 of 10', 'Numerical: 5 of 10', 'General: 4 of 10',
    'Mixed practice now gives you more of your weakest skills. This is not a prediction of your exam score.',
  ]);
  expect(lines.join()).not.toContain('%');
});
