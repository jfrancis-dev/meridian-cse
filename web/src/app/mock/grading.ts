import { Component, DestroyRef, inject, signal } from '@angular/core';
import { Room } from '../room';

const lineAfter = (seconds: number) => `Still grading, ${seconds} seconds so far. You can close the app, nothing is lost.`;

/** Shows that the grading goes on, which can take 10 seconds or more. The count also moves where nothing else may. */
@Component({
  imports: [Room],
  selector: 'app-grading',
  template: `
    <div class="bar" aria-hidden="true"><div></div></div>
    <app-room [texts]="[longest]"><p class="soft">{{ seconds() ? line(seconds()) : '' }}</p></app-room>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    .bar div {
      width: 30%;
      animation: pass 1.6s ease-in-out infinite alternate;
    }
    @keyframes pass {
      to {
        transform: translateX(233%);
      }
    }
  `,
})
export class Grading {
  /** In steps of 3, so that it stays quiet. */
  protected readonly seconds = signal(0);
  protected readonly line = lineAfter;
  protected readonly longest = lineAfter(100);

  constructor() {
    const timer = setInterval(() => this.seconds.update((seconds) => seconds + 3), 3000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
