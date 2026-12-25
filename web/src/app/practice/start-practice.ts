import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { diagnosticSize } from '../../../../shared/picking';
import type { NewSession } from '../../../../shared/quiz';
import type { Failure } from '../failure';
import { Opening } from './opening';
import { Problem } from './problem';

/**
 * Starts a practice of 10 questions, mixed or about one topic, or reviews: 10 that are due, or one `question`. Or opens
 * the starting test.
 */
@Component({
  imports: [Problem],
  selector: 'app-start-practice',
  template: `
    <button type="button" [class.quiet]="quiet() || topic()" [attr.aria-disabled]="opening.id() !== null" (click)="start()">
      {{ busy() ? 'Opening…' : label() }}
    </button>
    @if (failure(); as failure) {
      @if (kind() === 'review' && failure.code === 'not_found') {
        <p class="problem" role="alert">There is nothing to review here any more.</p>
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
  `,
})
export class StartPractice {
  readonly kind = input<NewSession['kind']>('practice');
  readonly topic = input<string>();
  readonly question = input<string>();
  readonly label = input('Mixed practice');
  /** For a screen that has another filled button. One about a topic is always quiet. */
  readonly quiet = input(false);

  /** The same for every try. */
  private readonly id = crypto.randomUUID();
  protected readonly opening = inject(Opening);
  protected readonly busy = computed(() => this.opening.id() === this.id);
  protected readonly failure = signal<Failure | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.opening.release(this.id));
  }

  protected async start(): Promise<void> {
    if (this.opening.id() !== null) return;
    this.failure.set(null);
    const kind = this.kind();
    const question = this.question();
    const count = kind === 'diagnostic' ? diagnosticSize : question ? 1 : 10;
    this.failure.set(await this.opening.start(this.id, { kind, topic: this.topic(), question, count }));
  }
}
