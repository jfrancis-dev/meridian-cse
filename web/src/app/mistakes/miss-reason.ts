import {
  afterNextRender, Component, DestroyRef, effect, ElementRef, inject, Injector, input, model, signal, viewChild,
} from '@angular/core';
import type { MissReason as Reason } from '../../../../shared/quiz';
import { Api } from '../api';
import { Failure } from '../failure';
import { Problem } from '../practice/problem';
import { Session } from '../session';

export const reasons: { value: Reason; label: string }[] = [
  { value: 'concept', label: "Didn't know how" },
  { value: 'careless', label: 'Misread it' },
  { value: 'rushed', label: 'Rushed' },
  { value: 'guessed', label: 'Guessed' },
];

/** Asks why she missed a question. One tap saves it. Give each question its own, so that nothing carries over. */
@Component({
  imports: [Problem],
  selector: 'app-miss-reason',
  template: `
    <h2 id="miss-reason">Why did you miss it?</h2>
    <div role="group" aria-labelledby="miss-reason">
      @for (item of reasons; track item.value) {
        @let chosen = reason() === item.value;
        <button
          type="button" class="quiet" [class.chosen]="chosen" [attr.aria-pressed]="chosen"
          [attr.aria-disabled]="saving()" (click)="choose(item.value)"
        >
          <span class="tick" aria-hidden="true">{{ chosen ? '✓' : '' }}</span>
          {{ item.label }}
        </button>
      }
    </div>
    @if (failure(); as failure) {
      <div #problem class="failed">
        <app-problem [failure]="failure" />
        @if (unknown()) {
          <p>Your choice may not be saved. Tap it again.</p>
        }
      </div>
    }
  `,
  styles: `
    :host,
    .failed {
      display: grid;
      gap: 0.5rem;
    }
    /* The buttons at the bottom of the player may cover the last part of the screen. */
    .failed {
      scroll-margin-bottom: 5rem;
    }
    h2 {
      margin: 0;
      font-size: 1rem;
      line-height: 1.3;
    }
    [role='group'] {
      display: grid;
      /* Four beside each other from a width of 36rem, else two, or one if the text is enlarged. */
      grid-template-columns: repeat(auto-fit, minmax(min(100%, max(8rem, min(40%, (36rem - 100%) * 999))), 1fr));
      gap: 0.5rem;
    }
    button {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      padding-inline: 0.375rem;
      text-align: start;
    }
    /* Always takes its place, so that a tap moves nothing below. */
    .tick {
      flex: none;
      width: 0.9em;
    }
    .chosen {
      border-color: var(--accent);
      background: var(--muted);
    }
    /* The choice already shows, so the text stays easy to read while it is saved. */
    button[aria-disabled='true'] {
      opacity: 1;
    }
  `,
})
export class MissReason {
  readonly questionId = input.required<string>();
  /** A tap changes it at once, before it is saved. */
  readonly reason = model.required<Reason | null>();

  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly problem = viewChild<ElementRef<HTMLElement>>('problem');
  protected readonly reasons = reasons;
  protected readonly saving = signal(false);
  protected readonly failure = signal<Failure | null>(null);
  /** True if the reply was lost and the server could not be asked. Then nothing shows as chosen. */
  protected readonly unknown = signal(false);

  constructor() {
    // In the player it may come below the edge of the short result.
    effect(() => {
      if (!this.failure()) return;
      afterNextRender(() => this.problem()?.nativeElement.scrollIntoView?.({ block: 'nearest' }), { injector: this.injector });
    });
  }

  protected async choose(reason: Reason): Promise<void> {
    const before = this.reason();
    if (this.saving() || reason === before) return;
    this.saving.set(true);
    this.failure.set(null);
    this.unknown.set(false);
    this.reason.set(reason);
    try {
      await this.api.changeMistake(this.questionId(), { reason });
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      if (error instanceof Failure && error.code === 'unavailable') return await this.askServer(reason, error);
      this.reason.set(before);
      this.failure.set(this.session.checkAccess(error));
    } finally {
      this.saving.set(false);
    }
  }

  /** The reply was lost, so the reason may be saved or not. Shows what the server has. */
  private async askServer(reason: Reason, lost: Failure): Promise<void> {
    try {
      const saved = (await this.api.mistake(this.questionId())).reason;
      this.reason.set(saved);
      if (saved !== reason) this.failure.set(lost);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      this.reason.set(null);
      this.unknown.set(true);
      this.failure.set(this.session.checkAccess(error));
    }
  }
}
