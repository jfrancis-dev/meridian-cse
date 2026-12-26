import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The part of Today that leads to her cards. */
@Component({
  imports: [RouterLink],
  selector: 'app-cards-entry',
  template: `<a class="tile" routerLink="/cards">My cards</a>`,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class CardsEntry {}
