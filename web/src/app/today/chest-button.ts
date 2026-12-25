import { Component, DestroyRef, inject } from '@angular/core';
import { BusyLabel } from '../busy-label';
import { Chest } from './chest';

/** Stands in the place of the main button when the plan is done. Two jobs, so two buttons. */
@Component({
  imports: [BusyLabel],
  selector: 'app-chest-button',
  template: `
    @if (chest.offers() === 'open') {
      <button type="button" class="open" [attr.aria-disabled]="chest.busy()" (click)="chest.open()">
        <svg viewBox="0 0 48 48" aria-hidden="true">
          <path d="M9 22h30v20H9z" />
          <g class="lid"><path d="M6 14h36v8H6zM24 14c-4-9-13-9-12-3 1 3 6 3 12 3zm0 0c4-9 13-9 12-3-1 3-6 3-12 3z" /></g>
          <path d="M24 22v20" />
        </svg>
        <app-busy-label label="Open your chest" [busy]="chest.busy()" />
      </button>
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
      flex-wrap: wrap; /* with very large text, and then it still fits the room of the main button */
      align-items: center;
      justify-content: center;
      gap: 0 0.75rem;
      font-size: 1.125rem;
    }
    svg {
      flex: none;
      width: 2.25rem;
      height: 2.25rem;
      overflow: visible;
      fill: none;
      stroke: currentColor;
      stroke-width: 3;
      stroke-linejoin: round;
    }
    /* Something is in there. It hops twice, and then it waits. */
    .lid {
      transform-origin: 6px 22px;
      animation: hop 600ms ease-in-out 500ms 2;
    }
    @keyframes hop {
      40% {
        transform: translateY(-3px) rotate(-7deg);
      }
    }
  `,
})
export class ChestButton {
  protected readonly chest = inject(Chest);

  constructor() {
    this.chest.watched = true;
    inject(DestroyRef).onDestroy(() => (this.chest.watched = false));
  }
}
