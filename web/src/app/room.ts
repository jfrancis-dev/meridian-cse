import { Component, input } from '@angular/core';

/**
 * A `.room` for one of several texts, which stands inside. Each text gets its own room at this place, because the one with
 * the most letters doesn't always need the most lines.
 */
@Component({
  selector: 'app-room',
  host: { class: 'room' },
  template: `
    @for (text of texts(); track $index) {
      <span class="room" aria-hidden="true" [attr.data-longest]="text"></span>
    }
    @for (text of problems(); track $index) {
      <span class="room bold" aria-hidden="true" [attr.data-longest]="text"></span>
    }
    <ng-content />
  `,
  styles: `
    /* As .problem. */
    .bold::after {
      font-weight: 600;
    }
  `,
})
export class Room {
  readonly texts = input<readonly string[]>([]);
  /** These are bold when she sees them, so they can need one line more. */
  readonly problems = input<readonly string[]>([]);
}
