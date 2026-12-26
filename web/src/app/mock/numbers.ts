import { Component, input, output } from '@angular/core';

export interface NumberOf {
  /** The id of the question. */
  id: string;
  number: number;
  /** What a screen reader says. */
  name: string;
  /** Beside the number. */
  sign?: string;
  /** True for a line below the number, false for its empty room. Left out, no number has that room. */
  line?: boolean;
}

/** A button for each question, with its number and what is known about it. The legend says what the signs mean. */
@Component({
  selector: 'app-numbers',
  template: `
    <p class="legend soft" aria-hidden="true">
      @for (one of legend(); track one.text) {
        <span><i [class.line]="!one.sign">{{ one.sign }}</i>{{ one.text }}</span>
      }
    </p>
    <ol>
      @for (one of numbers(); track one.id) {
        <li>
          <button type="button" class="quiet" [class.filled]="one.line" [attr.aria-label]="one.name" (click)="picked.emit(one.id)">
            <span>{{ one.number }}@if (one.sign) {<i>{{ one.sign }}</i>}</span>
            @if (one.line !== undefined) {
              <i class="line" [class.none]="!one.line"></i>
            }
          </button>
        </li>
      }
    </ol>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1.25rem;
    }
    .legend span {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
    }
    i {
      font-style: normal;
    }
    ol {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(3.5rem, 1fr));
      gap: 0.625rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    button {
      display: grid;
      justify-items: center;
      align-content: center;
      gap: 0.25rem;
      width: 100%;
      padding: 0.375rem 0.25rem;
      line-height: 1.25;
      font-variant-numeric: tabular-nums;
    }
    button i:not(.line) {
      margin-left: 0.125rem;
    }
    .filled {
      background: var(--muted);
    }
    .line {
      width: 1.5rem;
      height: 0.25rem;
      border-radius: 0.25rem;
      background: var(--accent);
    }
    .none {
      visibility: hidden;
    }
  `,
})
export class Numbers {
  readonly numbers = input.required<readonly NumberOf[]>();
  /** Without a sign, it is the line. */
  readonly legend = input.required<readonly { sign?: string; text: string }[]>();
  readonly picked = output<string>();
}
