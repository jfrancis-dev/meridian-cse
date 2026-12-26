import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The part of Today that leads to her cards. */
@Component({
  imports: [RouterLink],
  selector: 'app-cards-entry',
  template: `
    <a class="tile" routerLink="/cards">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5.5 5 6.6a1.5 1.5 0 0 0-1 1.9l3 10.6a1.5 1.5 0 0 0 1.5 1"/><rect x="9" y="3.5" width="11" height="15" rx="1.5"/><path d="m14.5 8 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z"/></svg>
      <span>My cards</span>
    </a>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class CardsEntry {}
