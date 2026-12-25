import type { LessonSlug } from '../../../shared/lessons';
import type { Step } from '../app/lessons/step-kinds';
import { mustBeTrue } from './assumptions/must-be-true';
import { takeItAway } from './assumptions/take-it-away';

/** The steps of each lesson in `shared/lessons.ts`. A lesson without a line here does not compile. */
export const contents: Record<LessonSlug, readonly Step[]> = {
  'must-be-true': mustBeTrue,
  'take-it-away': takeItAway,
};
