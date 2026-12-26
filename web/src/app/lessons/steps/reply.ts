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
        <span [class]="text.verdict.startsWith('✓') ? 'right' : 'wrong'"><b>{{ text.verdict }}</b> {{ text.why }}</span>
      }
    </p>
  `,
  styles: `
    /* The room of two lines and the space around them, so that a short reply moves nothing. */
    p {
      min-height: 3.75em;
      line-height: 1.4;
    }
    span {
      display: block;
      min-height: 3.75em;
      padding: 0.475em 0.75rem;
      border-inline-start: 0.25rem solid var(--tone);
      border-radius: 0.25rem 0.75rem 0.75rem 0.25rem;
      background: var(--card);
      animation: arrive 200ms ease-out;
    }
    .right {
      --tone: var(--right);
    }
    .wrong {
      --tone: var(--problem);
    }
    b {
      color: var(--tone);
      font-weight: 650;
    }
    @keyframes arrive {
      from {
        transform: translateY(0.375rem);
      }
    }
  `,
})
export class StepReply {
  readonly reply = input.required<Reply>();
}
