import { ErrorHandler, inject, Injectable } from '@angular/core';
import type { Feedback } from '../../../shared/quiz';

/** Something worth a sound or an effect. The core reports the first six, modules report the others. */
export type Moment =
  /** She tapped an option. It comes inside that tap, before the answer is sent. */
  | { kind: 'picked' }
  /** She left a practice, so nothing about its answers may follow her. */
  | { kind: 'left' }
  | { kind: 'correct' | 'missed'; feedback: Feedback }
  | { kind: 'cracked' | 'mastered' | 'levelUp' | 'lessonDone' | 'bossBeaten' | 'planDone' | 'opened' | 'mockDone' };

/** Passes on what happened. Nothing is kept, so a listener hears only what comes after it. */
@Injectable({ providedIn: 'root' })
export class Moments {
  private readonly errors = inject(ErrorHandler);
  private readonly listeners = new Set<(moment: Moment) => void>();

  /** Returns a function that stops it. */
  listen(listener: (moment: Moment) => void): () => void {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  /** Never throws: a broken effect must not disturb the one who reports, or the other listeners. */
  report(moment: Moment): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(moment);
      } catch (error) {
        this.errors.handleError(error);
      }
    }
  }
}
