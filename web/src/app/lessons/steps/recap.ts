import { Component, input } from '@angular/core';
import { NextStep } from '../next-step';

export interface RecapStep {
  text: string;
}

/** The one thing to take along. Every lesson ends with it. */
@Component({
  imports: [NextStep],
  selector: 'app-recap',
  template: `
    <div>
      <h2>Remember</h2>
      <p>{{ step().text }}</p>
    </div>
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
      border-radius: 0.75rem;
      background: var(--card);
      font-size: 1.25rem;
      font-weight: 650;
    }
    h2 {
      margin: 0 0 0.5rem;
      color: var(--soft-ink);
      font-size: 1rem;
    }
  `,
})
export class Recap {
  readonly step = input.required<RecapStep>();
}
