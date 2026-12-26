import { Component, computed, input, output, signal } from '@angular/core';
import type { NewSession } from '../../../../shared/quiz';
import { explain, explanations, type Failure, nothingToReview } from '../failure';
import { Room } from '../room';
import { StartPractice } from './start-practice';

/**
 * Starts a practice, in one topic or mixed, reviews, the starting test or a boss, with a line about it. If that fails, the reason takes the place of
 * the line, so nothing moves.
 */
@Component({
  imports: [Room, StartPractice],
  selector: 'app-practise-topic',
  template: `
    <app-start-practice
      [kind]="kind()" [topic]="topic()" [label]="label()" [quiet]="quiet()" [silent]="true" (failed)="tell($event)"
    />
    <!-- The line can be bold too. -->
    <app-room [problems]="texts()">
      @if (failure(); as failure) {
        <p class="problem" role="alert">{{ reason(failure) }}</p>
      } @else {
        <p class="soft" [class.gold]="gold()">{{ line() }}</p>
      }
    </app-room>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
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

  protected readonly texts = computed(() => [this.line(), ...explanations, ...(this.kind() === 'review' ? [nothingToReview] : [])]);
  protected readonly failure = signal<Failure | null>(null);

  protected reason(failure: Failure): string {
    return this.kind() === 'review' && failure.code === 'not_found' ? nothingToReview : explain(failure);
  }

  protected tell(failure: Failure | null): void {
    this.failure.set(failure);
    this.failed.emit(failure);
  }
}
