import { Component, input, output, signal } from '@angular/core';
import { explain, Failure } from '../failure';
import { StartPractice } from '../practice/start-practice';

const hint = 'Up to 10 questions, more of them from what you find hard.';
const [longest] = [hint, explain(new Failure('unavailable')), explain(new Failure('unavailable', null, true))].sort(
  (a, b) => b.length - a.length,
);

/** Starts a practice, in one topic or mixed. If that fails, the reason takes the place of the hint, so nothing moves. */
@Component({
  imports: [StartPractice],
  selector: 'app-practise-topic',
  template: `
    <app-start-practice [topic]="topic()" [label]="label()" [quiet]="quiet()" [silent]="true" (failed)="tell($event)" />
    <div class="room" [attr.data-longest]="longest">
      @if (failure(); as failure) {
        <p class="problem" role="alert">{{ explain(failure) }}</p>
      } @else {
        <p class="soft">{{ hint }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
    /* As bold as the message. */
    .room::after {
      font-weight: 600;
    }
    @media (min-width: 48rem) {
      app-start-practice {
        justify-self: start;
      }
    }
  `,
})
export class PractiseTopic {
  readonly topic = input<string>();
  readonly label = input.required<string>();
  readonly quiet = input(true);
  /** As in `StartPractice`. */
  readonly failed = output<Failure | null>();

  protected readonly explain = explain;
  protected readonly hint = hint;
  protected readonly longest = longest;
  protected readonly failure = signal<Failure | null>(null);

  protected tell(failure: Failure | null): void {
    this.failure.set(failure);
    this.failed.emit(failure);
  }
}
