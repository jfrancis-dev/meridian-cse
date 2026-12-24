import { Component, computed, DestroyRef, inject, Injectable, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api';
import type { Failure } from '../failure';
import { Session } from '../session';
import { Problem } from './problem';

/** The id of the practice that is opening. All start buttons share it, so only one opens at a time. */
@Injectable({ providedIn: 'root' })
class Opening {
  readonly id = signal<string | null>(null);
}

/** Starts a practice of 10 questions, mixed or about one topic, and opens it. */
@Component({
  imports: [Problem],
  selector: 'app-start-practice',
  template: `
    <button type="button" [class.quiet]="topic()" [attr.aria-disabled]="opening.id() !== null" (click)="start()">
      {{ busy() ? 'Opening…' : label() }}
    </button>
    @if (failure(); as failure) {
      <app-problem [failure]="failure" />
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
  readonly topic = input<string>();
  readonly label = input('Mixed practice');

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
      await this.api.startSession({ id: this.id, kind: 'practice', topic: this.topic(), count: 10 });
      // She may have opened something else in the meantime.
      if (!this.destroyRef.destroyed) await this.router.navigate(['/practice', this.id]);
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
