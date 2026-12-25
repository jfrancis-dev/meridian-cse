import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input, model, type Type } from '@angular/core';
import { isFormat } from '../../../../shared/formats';
import type { PublicQuestion } from '../../../../shared/question';
import { components } from './formats';
import { RichText } from './rich-text';

let count = 0;

/**
 * Shows one question and lets her choose once. The parent hears `chosenChange`, and passes `result`
 * when the answer is saved. For the next question, the parent sets `chosen` back to null.
 */
@Component({
  imports: [NgComponentOutlet, RichText],
  selector: 'app-question',
  template: `
    @let stimulus = question().stimulus;
    @if (stimulus) {
      @if (format(); as format) {
        <ng-container [ngComponentOutlet]="format" [ngComponentOutletInputs]="{ data: stimulus.data }" />
      } @else {
        <p>This question can't be shown yet.</p>
      }
    }
    <p class="stem" [id]="stemId"><app-rich-text [text]="question().stem" /></p>
    @if (canAnswer()) {
      <div class="options" role="group" [attr.aria-labelledby]="stemId">
        @for (option of question().options; track option.position) {
          @let verdict = verdictFor(option.position);
          <button
            type="button"
            [class.right]="verdict === 'right'"
            [class.wrong]="verdict === 'wrong'"
            [class.pressed]="!result() && picked() === option.position"
            [attr.aria-pressed]="picked() === option.position"
            [attr.aria-disabled]="picked() !== null"
            (click)="choose(option.position)"
          >
            <app-rich-text [text]="option.body" />
            @if (verdict === 'right') {
              <span class="verdict">✓ {{ picked() === option.position ? 'Correct' : 'Correct answer' }}</span>
            } @else if (verdict === 'wrong') {
              <span class="verdict">✗ Your answer</span>
            }
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1.25rem;
      min-width: 0;
    }
    .stem {
      font-size: 1.125rem;
    }
    .options {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.75rem;
    }
    button {
      display: grid;
      align-content: center;
      gap: 0.25rem;
      padding: 0.75rem 1rem;
      border-color: var(--line);
      background: var(--card);
      color: var(--ink);
      font-weight: 400;
      text-align: start;
      transition:
        transform 80ms ease-out,
        border-color 80ms ease-out;
    }
    /* The global style fades a disabled button. Here the text must stay easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
      cursor: default;
      transform: none;
    }
    .pressed {
      border-color: var(--accent);
      background: color-mix(in srgb, var(--accent) 12%, var(--card));
    }
    .right {
      border-color: var(--right);
    }
    .wrong {
      border-color: var(--problem);
    }
    .verdict {
      color: var(--right);
      font-weight: 650;
    }
    .wrong .verdict {
      color: var(--problem);
    }
    @media (prefers-reduced-motion: no-preference) {
      button.pressed[aria-disabled='true'] {
        transform: scale(0.98);
      }
    }
  `,
})
export class Question {
  readonly question = input.required<PublicQuestion>();
  /** The position she chose. A tap sets it at once, before the parent does anything. */
  readonly chosen = model<number | null>(null);
  readonly result = input<{ chosen: number; answer: number } | null>(null);

  protected readonly stemId = `question-stem-${++count}`;
  protected readonly picked = computed(() => this.result()?.chosen ?? this.chosen());
  /** Draws what the question is about. Null: there is nothing to draw, or the app can't show that kind. */
  protected readonly format = computed<Type<unknown> | null>(() => {
    const kind = this.question().stimulus?.kind;
    return kind !== undefined && isFormat(kind) ? components[kind] : null;
  });
  protected readonly canAnswer = computed(() => !this.question().stimulus || this.format() !== null);

  protected choose(position: number): void {
    if (this.picked() === null) this.chosen.set(position);
  }

  protected verdictFor(position: number): 'right' | 'wrong' | null {
    const result = this.result();
    if (!result) return null;
    if (position === result.answer) return 'right';
    return position === result.chosen ? 'wrong' : null;
  }
}
