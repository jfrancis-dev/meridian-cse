import { Component, input } from '@angular/core';
import { NextStep } from '../next-step';

export interface RuleStep {
  text: string;
}

/** Names the rule behind the puzzle she has just solved. */
@Component({
  imports: [NextStep],
  selector: 'app-rule',
  template: `
    <div>
      <h2>The rule</h2>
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
      border-inline-start: 0.375rem solid var(--accent);
      border-radius: 0.75rem;
      background: var(--card);
      font-size: 1.125rem;
    }
    h2 {
      margin: 0 0 0.5rem;
      font-size: 1rem;
    }
  `,
})
export class Rule {
  readonly step = input.required<RuleStep>();
}
