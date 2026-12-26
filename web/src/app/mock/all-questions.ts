import { Component, computed, input, output } from '@angular/core';
import type { DraftEntry } from '../../../../shared/mock-rules';

/** A number for each question, which opens it. A line below it says that it is answered, a flag that she marked it. */
@Component({
  selector: 'app-all-questions',
  template: `
    <p>{{ count() }}</p>
    <p class="legend soft" aria-hidden="true">
      <span><i class="line"></i>Answered</span>
      <span><i>⚑</i>Flagged</span>
    </p>
    <ol>
      @for (question of questions(); track question.id) {
        @let entry = entries()[question.id];
        <li>
          <button
            type="button" class="quiet" [class.answered]="entry?.chosen" [attr.aria-label]="nameOf($index + 1, entry)"
            (click)="picked.emit(question.id)"
          >
            <span>{{ $index + 1 }}@if (entry?.flagged) {<i>⚑</i>}</span>
            <i class="line" [class.none]="!entry?.chosen"></i>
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
    .answered {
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
export class AllQuestions {
  readonly questions = input.required<readonly { id: string }[]>();
  /** By question id. */
  readonly entries = input.required<Readonly<Record<string, DraftEntry>>>();
  readonly picked = output<string>();

  protected readonly count = computed(() => {
    const all = this.questions().map(({ id }) => this.entries()[id]);
    const answered = all.filter((entry) => entry?.chosen).length;
    return `${answered} of ${all.length} answered, ${all.filter((entry) => entry?.flagged).length} flagged`;
  });

  protected nameOf(number: number, entry: DraftEntry | undefined): string {
    return `Question ${number}, ${entry?.chosen ? 'answered' : 'blank'}${entry?.flagged ? ', flagged' : ''}`;
  }
}
