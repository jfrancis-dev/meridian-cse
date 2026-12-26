import { Component, computed, inject } from '@angular/core';
import { BusyLabel } from '../busy-label';
import { Problem } from '../practice/problem';
import { LessonFlow } from './lesson-flow';

/** The button that ends a step. A step draws it as soon as she may go on. */
@Component({
  imports: [BusyLabel, Problem],
  selector: 'app-next-step',
  template: `
    @if (flow.failure(); as failure) {
      <app-problem [failure]="failure" />
    }
    <button type="button" [attr.aria-disabled]="flow.saving()" (click)="flow.next(from)">
      <app-busy-label [label]="label()" busyLabel="Saving…" [busy]="flow.saving()" />
    </button>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
    }
    /* "Saving…" already says that it is busy, so it stays easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
    }
  `,
})
export class NextStep {
  protected readonly flow = inject(LessonFlow);
  /** The step this button belongs to, so that it can never end the one after it. */
  protected readonly from = this.flow.place();
  protected readonly label = computed(() => {
    if (this.flow.failure()) return 'Try again';
    return this.flow.isLast() ? 'Finish lesson' : 'Continue';
  });
}
