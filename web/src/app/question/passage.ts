import { Component, input } from '@angular/core';
import type { Stimulus } from '../../../../shared/question';

/** Never collapsed: some questions name a paragraph by its place. */
@Component({
  selector: 'app-passage',
  template: `
    <h2>{{ data().title }}</h2>
    @for (paragraph of data().paragraphs; track $index) {
      <p>{{ paragraph }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
      border-radius: 0.75rem;
      background: var(--card);
      overflow-wrap: anywhere;
    }
    h2 {
      margin: 0;
      font-size: 1.125rem;
      line-height: 1.3;
    }
  `,
})
export class Passage {
  readonly data = input.required<Extract<Stimulus, { kind: 'passage' }>['data']>();
}
