import { Component, input } from '@angular/core';

/** Empty or one reply. A new array each time, also for the same words. */
export type Reply = { verdict: string; why: string }[];

/** What a puzzle says to her last answer. It stands there from the start, or a screen reader would miss the first one. */
@Component({
  selector: 'app-step-reply',
  template: `
    <p role="status">
      <!-- A new element each time, so that the same reply twice is also read twice. -->
      @for (text of reply(); track text) {
        <span>{{ text.verdict }} {{ text.why }}</span>
      }
    </p>
  `,
  styles: `
    p {
      min-height: 3em;
    }
  `,
})
export class StepReply {
  readonly reply = input.required<Reply>();
}
