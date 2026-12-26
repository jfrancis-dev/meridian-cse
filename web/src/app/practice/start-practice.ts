import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { diagnosticSize } from '../../../../shared/picking';
import type { NewSession } from '../../../../shared/quiz';
import { BusyLabel } from '../busy-label';
import { type Failure, nothingToReview } from '../failure';
import { Opening } from './opening';
import { Problem } from './problem';

/**
 * Starts a practice of 10 questions, mixed or about one topic, or reviews: 10 that are due, or one `question`. Or opens
 * the starting test, or the boss of a topic.
 */
@Component({
  imports: [BusyLabel, Problem],
  selector: 'app-start-practice',
  template: `
    <button type="button" [class.quiet]="quiet() ?? !!topic()" [class.row]="note() !== undefined" [attr.aria-disabled]="opening.id() !== null" (click)="start()">
      <app-busy-label [label]="label()" [busy]="busy()" />
      @if (note(); as note) {
        <span class="soft">{{ note }}</span>
      }
    </button>
    @if (silent() ? null : failure(); as failure) {
      @if (kind() === 'review' && failure.code === 'not_found') {
        <p class="problem" role="alert">{{ nothingToReview }}</p>
      } @else {
        <app-problem [failure]="failure" />
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
    }
    /* In a list the names stand below each other, so they start at the left. */
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.125rem 1rem;
      height: 100%;
      padding-inline: 1rem;
      line-height: 1.375;
      text-align: start;
    }
    .row app-busy-label {
      flex: 1 1 9rem;
    }
    .row .soft {
      flex: none;
      font-weight: 400;
    }
  `,
})
export class StartPractice {
  readonly kind = input<NewSession['kind']>('practice');
  readonly topic = input<string>();
  readonly question = input<string>();
  readonly label = input('Mixed practice');
  /** For a list: the label then stands at the left, and this at the right, if it isn't empty. */
  readonly note = input<string>();
  /** For a screen that has another filled button. If nothing is said, one about a topic is quiet. */
  readonly quiet = input<boolean>();
  /** For a screen that shows a failure itself (`failed`), because a text below this button would move the others. */
  readonly silent = input(false);
  /** Why it didn't work, or null when she tries again. */
  readonly failed = output<Failure | null>();

  /** The same for every try. */
  private readonly id = crypto.randomUUID();
  protected readonly nothingToReview = nothingToReview;
  protected readonly opening = inject(Opening);
  protected readonly busy = computed(() => this.opening.id() === this.id);
  protected readonly failure = signal<Failure | null>(null);

  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.opening.release(this.id);
    });
  }

  protected async start(): Promise<void> {
    if (this.opening.id() !== null) return;
    this.tell(null);
    const kind = this.kind();
    const question = this.question();
    const count = kind === 'diagnostic' ? diagnosticSize : question ? 1 : 10;
    this.tell(await this.opening.start(this.id, { kind, topic: this.topic(), question, count }));
  }

  private tell(failure: Failure | null): void {
    this.failure.set(failure);
    if (!this.gone) this.failed.emit(failure);
  }
}
