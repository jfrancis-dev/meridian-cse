import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input, model, type Type } from '@angular/core';
import { isFormat } from '../../../../shared/formats';
import type { PublicQuestion } from '../../../../shared/question';
import { components, optionPicture } from './formats';
import { RichText } from './rich-text';

let count = 0;

/**
 * Shows one question and lets her choose once, or again and again if it is `changeable`. The parent hears `chosenChange`, and passes `result`
 * when the answer is saved. A result without her choice is that of a question she left blank. For the next question, the parent sets `chosen` back to null.
 * With the class `split`, a passage, table, chart or row of figures stands beside the question on a computer.
 */
@Component({
  imports: [NgComponentOutlet, RichText],
  selector: 'app-question',
  template: `
    @let stimulus = question().stimulus;
    <div class="body">
      @if (stimulus) {
        <div class="stimulus">
          @if (format(); as format) {
            <ng-container [ngComponentOutlet]="format" [ngComponentOutletInputs]="{ data: stimulus.data }" />
          } @else {
            <p>This question can't be shown yet.</p>
          }
        </div>
      }
      <div class="side">
        <p class="stem" [id]="stemId"><app-rich-text [text]="question().stem" /></p>
        @if (canAnswer()) {
          <div class="options" [class.pictures]="pictures()" role="group" [attr.aria-labelledby]="stemId">
            @for (option of question().options; track option.position) {
              @let verdict = verdictFor(option.position);
              <button
                type="button"
                class="quiet"
                [class.right]="verdict === 'right'"
                [class.wrong]="verdict === 'wrong'"
                [class.pressed]="!result() && picked() === option.position"
                [attr.aria-pressed]="picked() === option.position"
                [attr.aria-disabled]="locked()"
                (click)="choose(option.position)"
              >
                @if (pictures(); as picture) {
                  <ng-container [ngComponentOutlet]="picture" [ngComponentOutletInputs]="{ data: option.visual }" />
                  <span class="visually-hidden"><app-rich-text [text]="option.body" /></span>
                } @else {
                  <app-rich-text [text]="option.body" />
                }
                @if (verdict === 'right') {
                  <span class="verdict">✓ {{ picked() === option.position ? 'Correct' : 'Correct answer' }}</span>
                } @else if (verdict === 'wrong') {
                  <span class="verdict">✗ Your answer</span>
                }
              </button>
            }
          </div>
        }
        <!-- What the parent shows below the options, and below, over both columns, the result. -->
        <ng-content />
      </div>
    </div>
    <ng-content select="app-result-panel" />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      min-width: 0;
    }
    /* One column, in which what the parent adds can stick at the bottom of the screen. */
    .body,
    .side {
      display: contents;
    }
    /* The parent asks for two columns with the class "split". The shorter one stays while the page scrolls. */
    @media (min-width: 48rem) {
      :host(.split) .body {
        display: grid;
        grid-template-columns: minmax(0, 3fr) minmax(18rem, 2fr);
        gap: clamp(1rem, 3vw, 2rem);
      }
      :host(.split) :is(.stimulus, .side) {
        position: sticky;
        top: 1rem;
        align-self: start;
        min-width: 0;
      }
      :host(.split) .side {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 1rem;
      }
    }
    /* On a phone on its side the options are taller than the screen, so nothing stays: both columns scroll with the page. */
    @media (min-width: 48rem) and (max-height: 30rem) {
      :host(.split) :is(.stimulus, .side) {
        position: static;
      }
    }
    .stem {
      font-size: 1.25rem;
      line-height: 1.35;
    }
    .options {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.625rem;
    }
    /* Two in a row, or one if the text is large. Never three, because each takes more than a third. */
    .pictures {
      grid-template-columns: repeat(auto-fit, minmax(min(100%, max(8.25rem, 34%)), 1fr));
    }
    button {
      display: grid;
      align-content: center;
      gap: 0.25rem;
      padding: 0.5rem 0.75rem;
      font-weight: 400;
      line-height: 1.4;
      text-align: start;
    }
    /* From the top, so that the pictures stay in line when a verdict comes below one of them. */
    .pictures button {
      align-content: start;
      justify-items: center;
      text-align: center;
    }
    /* The global style fades a disabled button. Here the text must stay easy to read. */
    button[aria-disabled='true'] {
      opacity: 1;
      cursor: default;
    }
    .pressed {
      border-color: var(--accent);
      background: var(--muted);
    }
    .right {
      --edge: var(--right);
      border-color: var(--right);
    }
    .wrong {
      --edge: var(--problem);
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
      .pressed {
        box-shadow: none;
        transform: translateY(3px);
      }
    }
  `,
})
export class Question {
  readonly question = input.required<PublicQuestion>();
  /** The position she chose. A tap sets it at once, before the parent does anything. */
  readonly chosen = model<number | null>(null);
  readonly result = input<{ chosen: number | null; answer: number } | null>(null);
  /** Another option can take the place of the one she chose, as in a mock exam. */
  readonly changeable = input(false);

  protected readonly stemId = `question-stem-${++count}`;
  protected readonly picked = computed(() => {
    const result = this.result();
    return result ? result.chosen : this.chosen();
  });
  protected readonly locked = computed(() => !!this.result() || (this.picked() !== null && !this.changeable()));
  /** Draws what the question is about. Null: there is nothing to draw, or the app can't show that kind. */
  protected readonly format = computed<Type<unknown> | null>(() => {
    const kind = this.question().stimulus?.kind;
    return kind !== undefined && isFormat(kind) ? components[kind] : null;
  });
  /** Draws the options, if each has a picture. Their words are then for screen readers only, as in the exam. */
  protected readonly pictures = computed(() => (this.question().options.every((o) => o.visual) ? optionPicture : null));
  protected readonly canAnswer = computed(() => !this.question().stimulus || this.format() !== null);

  protected choose(position: number): void {
    if (!this.locked()) this.chosen.set(position);
  }

  protected verdictFor(position: number): 'right' | 'wrong' | null {
    const result = this.result();
    if (!result) return null;
    if (position === result.answer) return 'right';
    return position === result.chosen ? 'wrong' : null;
  }
}
