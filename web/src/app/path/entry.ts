import { Component, type Provider } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';

@Component({
  imports: [RouterLink],
  selector: 'app-path-entry',
  template: `
    <a class="tile" routerLink="/path">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 19h7a3.5 3.5 0 0 0 0-7h-5a3.5 3.5 0 0 1 0-7h7"/><circle cx="5.5" cy="19" r="2"/><circle cx="18.5" cy="5" r="2"/></svg>
      <span>Path</span>
    </a>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
class PathEntry {}

/** The line of this module in `app.config.ts`. */
export const pathEntry: Provider[] = [
  { provide: TODAY_ENTRY, multi: true, useValue: { component: PathEntry } satisfies TodayEntry },
];
