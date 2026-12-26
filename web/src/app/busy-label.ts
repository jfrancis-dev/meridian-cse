import { Component, input } from '@angular/core';
import { Room } from './room';

/** The label of a button, and the one it has while it works. It has room for both, so the button keeps its size. */
@Component({
  imports: [Room],
  selector: 'app-busy-label',
  template: `
    <app-room [texts]="[label(), busyLabel()]"><span>{{ busy() ? busyLabel() : label() }}</span></app-room>
  `,
  styles: `
    :host {
      display: block;
    }
    span {
      align-self: center;
    }
  `,
})
export class BusyLabel {
  readonly label = input.required<string>();
  readonly busyLabel = input('Opening…');
  readonly busy = input.required<boolean>();
}
