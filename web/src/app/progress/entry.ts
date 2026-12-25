import { Component, type Provider } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';

@Component({
  imports: [RouterLink],
  selector: 'app-progress-entry',
  template: `<a class="tile" routerLink="/progress">Progress</a>`,
  styles: `
    :host {
      display: contents;
    }
  `,
})
class ProgressEntry {}

/** The line of this module in `app.config.ts`. */
export const progressEntry: Provider[] = [
  { provide: TODAY_ENTRY, multi: true, useValue: { component: ProgressEntry } satisfies TodayEntry },
];
