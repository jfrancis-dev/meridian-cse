import { stages } from '../../mistakes/card-art';
import type { Moment } from '../../moments';
import type { Sound } from './sounds';

export type Result = Exclude<Moment, { kind: 'picked' | 'left' }>;

export interface Effect {
  kind: Result['kind'];
  size: 'small' | 'medium' | 'big';
  texts: string[];
  /** The points that fly to the pill, or 0. */
  xp: number;
  /** How many cracks the card has, from 0 to 3. */
  cracks: number;
  sound: Sound;
  /** The note of the scale that the sound starts on, from 1 to 8. */
  step: number;
}

const texts = {
  mastered: 'Gold card', levelUp: 'Level up', bossBeaten: 'Boss beaten', planDone: "Today's plan is done",
  opened: 'Something for you', lessonDone: 'Lesson finished', mockDone: 'Mock finished',
};
const crackTexts = stages.slice(1);
const sizes = ['small', 'medium', 'big'];

/**
 * The one effect for all that happened at once: that of the largest moment, or of the last one if two are as large.
 * `run` counts the right answers in a row, and `best` is the highest run so far.
 */
export function chooseEffect(batch: Result[], run: number, best: number): { effect: Effect | null; run: number; best: number } {
  let effect: Effect | null = null;
  let cracks = 1;
  for (const moment of batch) {
    let next: Effect;
    const plain = { kind: moment.kind, texts: [], xp: 0, cracks: 0, step: 1 };
    switch (moment.kind) {
      case 'correct': {
        run++;
        best = Math.max(best, run);
        cracks = Math.min(Math.max(moment.feedback.review?.streak ?? 1, 1), 3);
        const size = run % 5 === 0 ? 'medium' : 'small';
        next = {
          ...plain, size, texts: run > 1 ? [`${run} in a row`] : [], xp: moment.feedback.xp,
          sound: size === 'medium' ? 'medium' : 'correct', step: Math.min(run, 8),
        };
        break;
      }
      case 'missed':
        next = { ...plain, size: 'small', texts: ['New card to beat', ...(run > 1 ? [`Best run: ${best}`] : [])], sound: 'missed' };
        run = 0;
        break;
      case 'cracked':
        next = { ...plain, size: 'medium', texts: [crackTexts[cracks - 1]!], cracks, sound: 'cracked' };
        break;
      case 'lessonDone':
      case 'mockDone':
        next = { ...plain, size: 'medium', texts: [texts[moment.kind]], sound: 'medium' };
        break;
      default:
        next = { ...plain, size: 'big', texts: [texts[moment.kind]], sound: 'big' };
    }
    if (!effect || sizes.indexOf(next.size) >= sizes.indexOf(effect.size)) effect = next;
  }
  return { effect, run, best };
}
