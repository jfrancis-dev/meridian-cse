import type { LessonSlug } from '../../../shared/lessons';
import type { Step } from '../app/lessons/step-kinds';
import { mustBeTrue } from './assumptions/must-be-true';
import { takeItAway } from './assumptions/take-it-away';
import { whatElse } from './assumptions/what-else';
import { sameSizePieces } from './basic-operations/same-size-pieces';
import { martialLaw } from './constitution/martial-law';
import { jumpOrPercent } from './data-interpretation/jump-or-percent';
import { whatNext } from './environment/what-next';
import { realSubject } from './error-recognition/real-subject';
import { everyPerson } from './human-rights/every-person';
import { drawIt } from './logic/draw-it';
import { ifThen } from './logic/if-then';
import { surePlace } from './logic/sure-place';
import { lookAtGaps } from './number-sequence/look-at-gaps';
import { whoIsShe } from './paragraph-organization/who-is-she';
import { giftOrFavor } from './ra-6713/gift-or-favor';
import { pointToProof } from './reading-comprehension/point-to-proof';
import { linkFirst } from './sentence-completion/link-first';
import { besideItsWord } from './sentence-structure/beside-its-word';
import { exactSentence } from './word-analogy/exact-sentence';
import { whichWay } from './word-analogy/which-way';
import { praiseOrInsult } from './word-meaning/praise-or-insult';
import { sentenceProves } from './word-meaning/sentence-proves';
import { testThePart } from './word-meaning/test-the-part';
import { whatIsLeft } from './word-problems/what-is-left';

/** The steps of each lesson in `shared/lessons.ts`. A lesson without a line here does not compile. */
export const contents: Record<LessonSlug, readonly Step[]> = {
  'must-be-true': mustBeTrue,
  'take-it-away': takeItAway,
  'what-else': whatElse,
  'exact-sentence': exactSentence,
  'which-way': whichWay,
  'draw-it': drawIt,
  'if-then': ifThen,
  'sure-place': surePlace,
  'sentence-proves': sentenceProves,
  'test-the-part': testThePart,
  'praise-or-insult': praiseOrInsult,
  'same-size-pieces': sameSizePieces,
  'what-is-left': whatIsLeft,
  'look-at-gaps': lookAtGaps,
  'jump-or-percent': jumpOrPercent,
  'link-first': linkFirst,
  'beside-its-word': besideItsWord,
  'who-is-she': whoIsShe,
  'real-subject': realSubject,
  'point-to-proof': pointToProof,
  'martial-law': martialLaw,
  'gift-or-favor': giftOrFavor,
  'every-person': everyPerson,
  'what-next': whatNext,
};
