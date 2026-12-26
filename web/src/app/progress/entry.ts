import { Component, type Provider } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';

@Component({
  imports: [RouterLink],
  selector: 'app-progress-entry',
  template: `
    <a class="tile" routerLink="/progress">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20.5h16"/><path stroke-width="3" stroke-linecap="butt" d="M7 17.5v-4M12 17.5V9M17 17.5V4.5"/></svg>
      <span>Progress</span>
    </a>
  `,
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
