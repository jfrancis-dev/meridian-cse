import { Component, computed, input, output } from '@angular/core';
import type { DraftEntry } from '../../../../shared/mock-rules';
import { type NumberOf, Numbers } from './numbers';

/** A number for each question, which opens it. A line below it says that it is answered, a flag that she marked it. */
@Component({
  imports: [Numbers],
  selector: 'app-all-questions',
  template: `
    <p>{{ count() }}</p>
    <app-numbers [numbers]="numbers()" [legend]="legend" (picked)="picked.emit($event)" />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      align-content: start;
      gap: 1rem;
    }
  `,
})
export class AllQuestions {
  readonly questions = input.required<readonly { id: string }[]>();
  /** By question id. */
  readonly entries = input.required<Readonly<Record<string, DraftEntry>>>();
  readonly picked = output<string>();

  protected readonly legend = [{ text: 'Answered' }, { sign: '⚑', text: 'Flagged' }];
  protected readonly count = computed(() => {
    const all = this.questions().map(({ id }) => this.entries()[id]);
    const answered = all.filter((entry) => entry?.chosen).length;
    return `${answered} of ${all.length} answered, ${all.filter((entry) => entry?.flagged).length} flagged`;
  });
  protected readonly numbers = computed(() => this.questions().map(({ id }, i): NumberOf => {
    const entry = this.entries()[id];
    const [line, flagged] = [!!entry?.chosen, !!entry?.flagged];
    const name = `Question ${i + 1}, ${line ? 'answered' : 'blank'}${flagged ? ', flagged' : ''}`;
    return { id, number: i + 1, name, line, ...(flagged ? { sign: '⚑' } : {}) };
  }));
}
