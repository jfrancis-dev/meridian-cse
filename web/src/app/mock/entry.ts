import { Component, DestroyRef, inject, type Provider, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api';
import { Room } from '../room';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';
import { Saver } from './saver';

/** The tile. If the app can't find out whether a mock is open, it still leads to the screen that says so. */
@Component({
  imports: [Room, RouterLink],
  selector: 'app-mock-entry',
  template: `
    <a class="tile" routerLink="/mock">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5M12 2.5V6"/></svg>
      <app-room [texts]="[start, goOn]"><span>{{ open() ? goOn : start }}</span></app-room>
    </a>
  `,
  styles: `
    :host {
      display: contents;
    }
    span {
      align-self: center;
    }
  `,
})
class MockEntry {
  protected readonly start = 'Mock exam';
  protected readonly goOn = 'Continue mock';
  protected readonly open = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(Api).mocks().then(
      ({ open }) => {
        if (!destroyRef.destroyed) this.open.set(!!open);
      },
      () => {},
    );
  }
}

/** The line of this module in `app.config.ts`. */
export const mockEntry: Provider[] = [
  {
    provide: TODAY_ENTRY,
    multi: true,
    useFactory: (): TodayEntry => {
      const saver = inject(Saver);
      return {
        component: MockEntry,
        // An answer in an open mock changes nothing in the plan, so the plan doesn't wait for it.
        sendUnsent: async () => {
          void saver.sendAll();
          return false;
        },
      };
    },
  },
];
