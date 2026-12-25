import type { LessonSlug } from '../../../shared/lessons';
import type { Step } from '../app/lessons/step-kinds';
import { mustBeTrue } from './assumptions/must-be-true';
import { takeItAway } from './assumptions/take-it-away';
import { sameSizePieces } from './basic-operations/same-size-pieces';
import { drawIt } from './logic/draw-it';
import { ifThen } from './logic/if-then';
import { exactSentence } from './word-analogy/exact-sentence';
import { whichWay } from './word-analogy/which-way';
import { whatIsLeft } from './word-problems/what-is-left';

/** The steps of each lesson in `shared/lessons.ts`. A lesson without a line here does not compile. */
export const contents: Record<LessonSlug, readonly Step[]> = {
  'must-be-true': mustBeTrue,
  'take-it-away': takeItAway,
  'exact-sentence': exactSentence,
  'which-way': whichWay,
  'draw-it': drawIt,
  'if-then': ifThen,
  'same-size-pieces': sameSizePieces,
  'what-is-left': whatIsLeft,
};
