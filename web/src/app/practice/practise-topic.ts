import { Component, computed, input, output, signal } from '@angular/core';
import type { NewSession } from '../../../../shared/quiz';
import { explain, Failure } from '../failure';
import { StartPractice } from './start-practice';

const problems = [explain(new Failure('unavailable')), explain(new Failure('unavailable', null, true))];

/**
 * Starts a practice, in one topic or mixed, or a boss, with a line about it. If that fails, the reason takes the place of
 * the line, so nothing moves.
 */
@Component({
  imports: [StartPractice],
  selector: 'app-practise-topic',
  template: `
    <app-start-practice
      [kind]="kind()" [topic]="topic()" [label]="label()" [quiet]="quiet()" [silent]="true" (failed)="tell($event)"
    />
    <div class="room">
      <!-- Each text gets its own room at this place. The one with the most letters doesn't always need the most lines. -->
      @for (text of texts(); track $index) {
        <span class="room" aria-hidden="true" [attr.data-longest]="text"></span>
      }
      @if (failure(); as failure) {
        <p class="problem" role="alert">{{ explain(failure) }}</p>
      } @else {
        <p class="soft" [class.gold]="gold()">{{ line() }}</p>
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
    .gold {
      color: var(--gold);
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
  readonly kind = input<NewSession['kind']>('practice');
  readonly topic = input<string>();
  readonly label = input.required<string>();
  readonly line = input.required<string>();
  /** The line is about something she has won. */
  readonly gold = input(false);
  readonly quiet = input(true);
  /** As in `StartPractice`. */
  readonly failed = output<Failure | null>();

  protected readonly explain = explain;
  protected readonly texts = computed(() => [this.line(), ...problems]);
  protected readonly failure = signal<Failure | null>(null);

  protected tell(failure: Failure | null): void {
    this.failure.set(failure);
    this.failed.emit(failure);
  }
}
