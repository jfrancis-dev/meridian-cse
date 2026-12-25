import { Component, computed, DestroyRef, inject, Injectable, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { diagnosticSize } from '../../../../shared/picking';
import type { NewSession } from '../../../../shared/quiz';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Session } from '../session';
import { Problem } from './problem';

/** The id of the practice that is opening. All start buttons share it, so only one opens at a time. */
@Injectable({ providedIn: 'root' })
class Opening {
  readonly id = signal<string | null>(null);
}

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

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  /** The same for every try, so a try that was saved but not answered opens that practice. */
  private readonly id = crypto.randomUUID();
  protected readonly opening = inject(Opening);
  protected readonly busy = computed(() => this.opening.id() === this.id);
  protected readonly failure = signal<Failure | null>(null);

  constructor() {
    this.destroyRef.onDestroy(() => this.release());
  }

  protected async start(): Promise<void> {
    if (this.opening.id() !== null) return;
    this.opening.id.set(this.id);
    this.failure.set(null);
    try {
      const kind = this.kind();
      const question = this.question();
      const count = kind === 'diagnostic' ? diagnosticSize : question ? 1 : 10;
      const session = await this.api.startSession({ id: this.id, kind, topic: this.topic(), question, count });
      // There is only one starting test, so the server may return the one she already has.
      const id = kind === 'diagnostic' ? session.id : this.id;
      // She may have opened something else in the meantime.
      if (!this.destroyRef.destroyed) await this.router.navigate(['/practice', id]);
    } catch (error) {
      this.failure.set(this.session.checkAccess(error));
    } finally {
      this.release();
    }
  }

  private release(): void {
    if (this.busy()) this.opening.id.set(null);
  }
}
