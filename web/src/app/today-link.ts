import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The way out of a practice, review or lesson that is not finished. It stands in the first row, `.top` in styles.css.
 * It can be tapped in the space around that row too, and that adds no height.
 */
@Component({
  imports: [RouterLink],
  selector: 'app-today-link',
  template: `<a routerLink="/"><span aria-hidden="true">← </span>Today</a>`,
  styles: `
    :host {
      display: contents;
    }
    /* 0.75rem above and below a line of 1.25rem: 44px. */
    a {
      flex: none;
      margin: -0.75rem -0.5rem;
      padding: 0.75rem 0.5rem;
      line-height: 1.25rem;
      text-decoration: none;
      touch-action: manipulation;
    }
    /* Inside, or the top of the ring would be off the screen. */
    a:focus-visible {
      outline-offset: -4px;
      border-radius: 0.75rem;
    }
  `,
})
export class TodayLink {}
