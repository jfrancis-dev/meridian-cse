import { Component, inject } from '@angular/core';
import type { Feedback } from '../../../../../shared/quiz';
import { Moments, type Moment } from '../../moments';

const feedback = (correct: boolean): Feedback => ({
  correct, chosen: 1, answer: correct ? 1 : 2, rationales: {}, solution: '', trap: null, source: null, xp: correct ? 10 : 0,
  card: null, review: null, reason: null,
});
const picked: Moment = { kind: 'picked' };
const correct: Moment = { kind: 'correct', feedback: feedback(true) };

/** For development only (see screens.ts): one button for each kind of moment, reported as the app reports it. */
@Component({
  selector: 'app-effects-preview',
  template: `
    <main class="screen">
      <h1>Effects preview</h1>
      @for (example of examples; track example.name) {
        <button type="button" class="quiet" (click)="report(example.moments)">{{ example.name }}</button>
      }
    </main>
  `,
})
export class EffectsPreview {
  private readonly moments = inject(Moments);
  protected readonly examples: { name: string; moments: Moment[] }[] = [
    { name: 'picked', moments: [picked] },
    { name: 'correct', moments: [picked, correct] },
    { name: 'missed', moments: [picked, { kind: 'missed', feedback: feedback(false) }] },
    { name: 'cracked', moments: [picked, correct, { kind: 'cracked' }] },
    { name: 'mastered', moments: [picked, correct, { kind: 'mastered' }] },
    ...(['levelUp', 'lessonDone', 'bossBeaten', 'planDone', 'opened', 'mockDone'] as const).map((kind) => ({ name: kind, moments: [{ kind }] })),
  ];

  protected report(moments: Moment[]): void {
    for (const moment of moments) this.moments.report(moment);
  }
}
