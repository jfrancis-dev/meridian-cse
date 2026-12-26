import type { Feedback } from '../../../../../shared/quiz';
import type { Moment } from '../../moments';
import { chooseEffect } from './choose-effect';

type Result = Parameters<typeof chooseEffect>[0][number];
const feedback = (xp = 0, streak?: number): Feedback => ({
  correct: true, chosen: 3, answer: 3, rationales: {}, solution: '', trap: null, source: null, xp, card: null, reason: null,
  review: streak === undefined ? null : { dueOn: null, streak, mastered: false },
});
const correct = (xp = 0, streak?: number): Result => ({ kind: 'correct', feedback: feedback(xp, streak) });
const missed: Result = { kind: 'missed', feedback: { ...feedback(), correct: false, chosen: 1 } };

test.each<[string, Result[], number, object]>([
  ['the first right answer', [correct()], 0, { size: 'small', texts: [], xp: 0, sound: 'correct' }],
  ['the second one, with XP', [correct(10)], 1, { size: 'small', texts: ['2 in a row'], xp: 10, sound: 'correct' }],
  ['the fifth in a row', [correct(15)], 4, { size: 'medium', texts: ['5 in a row'], xp: 15, sound: 'medium', step: 5 }],
  ['the tenth in a row', [correct()], 9, { size: 'medium', texts: ['10 in a row'], sound: 'medium', step: 8 }],
  ['a miss', [missed], 0, { size: 'small', texts: ['New card to beat'], sound: 'missed' }],
  ['a miss after one right answer', [missed], 1, { size: 'small', texts: ['New card to beat'], sound: 'missed' }],
  ['a miss that ends a run', [missed], 6, { size: 'small', texts: ['New card to beat', 'Best run: 6'], sound: 'missed' }],
  ['the first crack', [correct(20, 1), { kind: 'cracked' }], 0, { size: 'medium', texts: ['Cracked'], cracks: 1, sound: 'cracked' }],
  ['the second crack', [correct(20, 2), { kind: 'cracked' }], 0, { size: 'medium', texts: ['Cracked twice'], cracks: 2, sound: 'cracked' }],
  ['the third crack', [correct(20, 3), { kind: 'cracked' }], 0, { size: 'medium', texts: ['Nearly broken'], cracks: 3, sound: 'cracked' }],
  ['a crack in the fifth right answer', [correct(20, 2), { kind: 'cracked' }], 4, { kind: 'cracked', texts: ['Cracked twice'] }],
  ['a crack without its answer', [{ kind: 'cracked' }], 0, { size: 'medium', texts: ['Cracked'], cracks: 1, sound: 'cracked' }],
  ['a gold card', [correct(70, 4), { kind: 'mastered' }], 4, { size: 'big', texts: ['Gold card'], xp: 0, sound: 'big' }],
  ['a new level', [{ kind: 'levelUp' }], 0, { size: 'big', texts: ['Level up'], sound: 'big' }],
  ['a boss', [{ kind: 'bossBeaten' }], 0, { size: 'big', texts: ['Boss beaten'], sound: 'big' }],
  ['the plan', [{ kind: 'planDone' }], 0, { size: 'big', texts: ["Today's plan is done"], sound: 'big' }],
  ['a treat, or a chest before the plan is done', [{ kind: 'opened' }], 0, { size: 'big', texts: ['Something for you'], sound: 'big' }],
  ['a lesson', [{ kind: 'lessonDone' }], 0, { size: 'medium', texts: ['Lesson finished'], sound: 'medium' }],
  ['a mock', [{ kind: 'mockDone' }], 0, { size: 'medium', texts: ['Mock finished'], sound: 'medium' }],
  ['a big one before a small one', [{ kind: 'planDone' }, correct()], 0, { size: 'big', kind: 'planDone' }],
])('%s', (_name, batch, run, expected) => {
  expect(chooseEffect(batch, run, run).effect).toMatchObject(expected);
});

test('nothing gives no effect', () => {
  expect(chooseEffect([], 2, 3)).toEqual({ effect: null, run: 2, best: 3 });
});

test('the chime climbs for 8 right answers, stays there, and starts again after a miss; the best run stays', () => {
  let state = { run: 0, best: 0 };
  const steps: number[] = [];
  const texts: string[] = [];
  const play = (moment: Moment) => {
    const { effect, ...next } = chooseEffect([moment as Result], state.run, state.best);
    state = next;
    if (moment.kind === 'correct') steps.push(effect!.step);
    else texts.push(effect!.texts.join(', '));
  };
  for (let i = 0; i < 9; i++) play(correct());
  play(missed);
  for (let i = 0; i < 3; i++) play(correct());
  play(missed);
  play(missed);
  expect(steps).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8, 1, 2, 3]);
  expect(texts).toEqual(['New card to beat, Best run: 9', 'New card to beat, Best run: 9', 'New card to beat']);
  expect(state).toEqual({ run: 0, best: 9 });
});
