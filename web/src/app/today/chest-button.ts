import { Component, DestroyRef, inject, input } from '@angular/core';
import { BusyLabel } from '../busy-label';
import { Chest } from './chest';
import { ChestDrawing } from './chest-drawing';

/** Opens her chest, or the treat that waits. Each job has its own button, and so has each treat, or a double tap would open two. */
@Component({
  imports: [BusyLabel, ChestDrawing],
  selector: 'app-chest-button',
  template: `
    @if (chest.offers() === 'open') {
      <button type="button" class="open" [class.quiet]="quiet()" [attr.aria-disabled]="chest.busy()" (click)="chest.open()">
        <app-chest-drawing class="waits" />
        <app-busy-label label="Open your chest" [busy]="chest.busy()" />
      </button>
    } @else if (chest.offers() === 'treat') {
      @for (id of [chest.treat()]; track id) {
        <button type="button" class="open" [class.quiet]="quiet()" [attr.aria-disabled]="chest.busy()" (click)="chest.openTreat()">
          <app-chest-drawing class="waits" />
          <app-busy-label label="Open your treat" [busy]="chest.busy()" />
        </button>
      }
    } @else if (chest.offers() === 'load') {
      <button type="button" class="quiet" [attr.aria-disabled]="chest.busy()" (click)="chest.tryAgain()">
        <app-busy-label label="Try again" busyLabel="Loading…" [busy]="chest.busy()" />
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
    }
    .open {
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.125rem;
    }
    /* With very large text the words need the whole width. The drawing then gives way, or the button would be higher than
       the room of the main button, and move what is below. */
    app-busy-label {
      flex: none;
      max-width: 100%;
    }
    app-chest-drawing {
      flex: 0 1 2.75rem; /* with the gap to the words */
      min-width: 0;
      height: 2rem;
    }
  `,
})
export class ChestButton {
  /** It stands below another button, which is the main one. */
  readonly quiet = input(false);
  protected readonly chest = inject(Chest);

  constructor() {
    // Counted, because the new one can come before the old one goes, if it changes its place.
    this.chest.watched++;
    inject(DestroyRef).onDestroy(() => void this.chest.watched--);
  }
}
