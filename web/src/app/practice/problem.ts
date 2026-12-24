import { Component, input } from '@angular/core';
import { explain, type Failure } from '../failure';

/** Says why a request failed, with the code she can send to report it. */
@Component({
  selector: 'app-problem',
  template: `
    <p class="problem" role="alert">{{ explain(failure()) }}</p>
    @if (failure().requestId; as id) {
      <p class="soft">If it keeps happening, send this code: {{ id }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
    }
    .soft {
      overflow-wrap: anywhere;
    }
  `,
})
export class Problem {
  readonly failure = input.required<Failure>();
  protected readonly explain = explain;
}
