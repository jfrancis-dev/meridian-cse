import { Component, input } from '@angular/core';
import type { Explanation } from '../../../../../shared/quiz';
import { NextStep } from '../next-step';

export interface RecapStep {
  text: string;
  /** Official sources of the facts in the lesson. */
  sources?: NonNullable<Explanation['source']>[];
}

/** The one thing to take along. Every lesson ends with it. */
@Component({
  imports: [NextStep],
  selector: 'app-recap',
  template: `
    <div class="panel">
      <h2>Remember</h2>
      <p>{{ step().text }}</p>
    </div>
    @for (source of step().sources; track $index) {
      <p class="soft">
        Source: <a [href]="source.url" target="_blank" rel="noopener">{{ source.title }}</a>, {{ source.locator }}
      </p>
    }
    <app-next-step />
  `,
  styles: `
    :host {
      display: grid;
      gap: 1.25rem;
    }
    div {
      padding: 1.25rem;
      border: 2px solid var(--accent);
      font-size: 1.25rem;
      font-weight: 650;
    }
    h2 {
      margin: 0 0 0.5rem;
      color: var(--soft-ink);
      font-size: 1rem;
    }
    .soft {
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
  `,
})
export class Recap {
  readonly step = input.required<RecapStep>();
}
