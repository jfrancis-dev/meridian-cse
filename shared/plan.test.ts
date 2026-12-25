import { expect, test } from 'vitest';
import { lessonQuestions, minutesFor, needsLesson, nextStep, planFor, planSize, type NextLesson, type Step } from './plan.js';
import type { Today } from './quiz.js';

test('the size of the day follows her minutes, and stays between 1 and 50', () => {
  expect([15, 30, 45].map(planSize)).toEqual([10, 20, 30]);
  expect([0, 1, 75, 600].map(planSize)).toEqual([1, 1, 50, 50]);
  expect([7, 8].map(lessonQuestions)).toEqual([5, 6]);
  expect([20, 7, 1].map(minutesFor)).toEqual([30, 11, 2]);
});

test('answers and finished lessons use up the day, and never more than all of it', () => {
  expect(planFor(30, 0, [])).toEqual({ size: 20, left: 20, lessonDone: false });
  expect(planFor(30, 3, [7])).toEqual({ size: 20, left: 12, lessonDone: true });
  expect(planFor(30, 3, [7, 8])).toEqual({ size: 20, left: 6, lessonDone: true });
  expect(planFor(15, 25, [])).toEqual({ size: 10, left: 0, lessonDone: false });
});

const place = (answered: number, total: number) => ({ id: 'p-1', answered, total });
const finished = { id: 'd-1', answered: 40, total: 40, finished: true };
const begun = { id: 'd-1', answered: 12, total: 40, finished: false };
const today = (left: number, more: Partial<Today> = {}, lessonDone = false): Today => ({
  open: null, due: 0, diagnostic: finished, plan: { size: 20, left, lessonDone }, ...more,
});
const lesson: NextLesson = { label: 'Lesson: One', link: '/lessons/one', minutes: 7, started: false };
const itsStep: Step = { kind: 'lesson', label: 'Lesson: One', link: '/lessons/one' };

test.each<[string, Today, NextLesson | null, Step]>([
  ['done, whatever else waits', today(0, { due: 5, diagnostic: null, open: place(3, 10) }), lesson, { kind: 'done' }],
  ['reviews come first', today(20, { due: 12, diagnostic: null, open: place(3, 10) }), lesson, { kind: 'reviews', count: 12 }],
  ['at most as many reviews as are left', today(8, { due: 40 }), lesson, { kind: 'reviews', count: 8 }],
  ['then the starting test', today(20, { diagnostic: null, open: place(3, 10) }), lesson, { kind: 'diagnostic', open: null }],
  ['which goes on until its end', today(8, { diagnostic: begun }), lesson, { kind: 'diagnostic', open: begun }],
  ['but not if all of it is answered', today(8, { diagnostic: { ...begun, answered: 40 } }), lesson, itsStep],
  ['or if it was finished with less', today(8, { diagnostic: { ...finished, answered: 39 } }), lesson, itsStep],
  ['or if it is not built', today(8, { diagnostic: undefined }), lesson, itsStep],
  ['then a lesson', today(20, { open: place(3, 10) }), lesson, itsStep],
  ['that just fits', today(5), lesson, itsStep],
  ['not one that does not fit', today(4), lesson, { kind: 'practice', count: 4 }],
  ['unless she has started it', today(1), { ...lesson, started: true }, itsStep],
  ['or it has no length', today(1), { label: 'Lesson: One', link: '/lessons/one' }, itsStep],
  ['one lesson a day', today(12, {}, true), { ...lesson, started: true }, { kind: 'practice', count: 12 }],
  ['then the practice that is open', today(12, { open: place(3, 10) }), null, { kind: 'continue', open: place(3, 10) }],
  ['if a question is left in it', today(12, { open: place(10, 10) }), null, { kind: 'practice', count: 12 }],
  ['then the rest as practice', today(20), null, { kind: 'practice', count: 20 }],
])('%s', (_name, now, next, step) => expect(nextStep(now, next)).toEqual(step));

test('the next lesson is needed only when it can be its turn', () => {
  expect(needsLesson(today(20))).toBe(true);
  expect(needsLesson(today(20, {}, true))).toBe(false);
  expect([today(0), today(20, { due: 1 }), today(20, { diagnostic: null }), today(20, { diagnostic: begun })].map(needsLesson))
    .toEqual([false, false, false, false]);
});
