import { Component, inject } from '@angular/core';
import { Room } from '../room';
import { Chest } from './chest';
import { ChestDrawing } from './chest-drawing';

/** The row of the daily chest: what earns it, that it waits, or what earns the next one. */
@Component({
  imports: [ChestDrawing, Room],
  selector: 'app-chest-status',
  template: `
    <app-chest-drawing [open]="chest.status().open" />
    <app-room [texts]="chest.statuses">
      <p role="status">{{ chest.status().text }}</p>
    </app-room>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 1.75rem minmax(0, 1fr);
      align-items: center;
      gap: 0.75rem;
      padding: 0.5rem 0.875rem;
      border-radius: 0.75rem;
      background: var(--muted);
      line-height: 1.375;
    }
    app-chest-drawing {
      height: 1.75rem;
    }
    p {
      align-self: center;
    }
  `,
})
export class ChestStatus {
  protected readonly chest = inject(Chest);
}
