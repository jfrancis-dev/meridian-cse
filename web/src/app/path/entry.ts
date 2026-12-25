import { Component, type Provider } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';

@Component({
  imports: [RouterLink],
  selector: 'app-path-entry',
  template: `<a class="tile" routerLink="/path">Path</a>`,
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
