import { NgComponentOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import type { PublicQuestion } from '../../../../shared/question';
import type { Explanation as Solved } from '../../../../shared/quiz';
import { optionPicture } from '../question/formats';
import { RichText } from '../question/rich-text';
import { trapName } from './trap';

/** Why the answer is right, and why each other option is wrong. `chosen` is null if she left the question blank. */
@Component({
  imports: [NgComponentOutlet, RichText],
  selector: 'app-explanation',
  host: { class: 'panel' },
  template: `
    @let result = explanation();
    @if (!result.correct && result.chosen !== null) {
      <section>
        <h2>Why your answer is wrong</h2>
        <p><app-rich-text [text]="result.rationales[result.chosen] ?? ''" /></p>
      </section>
    }
    <section>
      <h2>Why the correct answer is right</h2>
      <p><app-rich-text [text]="reason()" /></p>
      @if (result.solution !== reason()) {
        <p><app-rich-text [text]="result.solution" /></p>
      }
      @if (trap(); as trap) {
        <p class="soft">The trap: {{ trap }}</p>
      }
    </section>
    <details>
      <summary>Why the other options are wrong</summary>
      <ul>
        @for (option of others(); track option.position) {
          <li>
            @if (option.visual && picture) {
              <div class="drawing">
                <ng-container [ngComponentOutlet]="picture" [ngComponentOutletInputs]="{ data: option.visual }" />
              </div>
            }
            <strong><app-rich-text [text]="option.body" /></strong>
            <p><app-rich-text [text]="result.rationales[option.position] ?? ''" /></p>
          </li>
        }
      </ul>
    </details>
    @if (result.source; as source) {
      <p class="soft">
        Source: <a [href]="source.url" target="_blank" rel="noopener">{{ source.title }}</a>, {{ source.locator }}
      </p>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 1rem;
      padding: 1rem;
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    section,
    ul {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.5rem;
    }
    h2 {
      margin: 0;
      font-size: 1rem;
      line-height: 1.3;
    }
    summary {
      padding-block: 0.75rem;
      color: var(--accent);
      font-weight: 650;
      cursor: pointer;
    }
    ul {
      gap: 1rem;
      margin: 0.25rem 0 0;
      padding: 0;
      list-style: none;
    }
    .drawing {
      margin-bottom: 0.25rem;
    }
  `,
})
export class Explanation {
  readonly question = input.required<PublicQuestion>();
  readonly explanation = input.required<Omit<Solved, 'chosen'> & { chosen: number | null }>();

  protected readonly picture = optionPicture;
  /** Why this option is right. The solution may only say how to work it out. */
  protected readonly reason = computed(() => this.explanation().rationales[this.explanation().answer] ?? '');
  protected readonly trap = computed(() => {
    const { trap } = this.explanation();
    return trap && trapName(trap);
  });
  /** The wrong options that she did not choose. */
  protected readonly others = computed(() => {
    const { answer, chosen } = this.explanation();
    return this.question().options.filter((o) => o.position !== answer && o.position !== chosen);
  });
}
