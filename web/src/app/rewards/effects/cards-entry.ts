import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sounds } from './sounds';

/** The part of Today that leads to her cards and holds the switch for the sounds. */
@Component({
  imports: [RouterLink],
  selector: 'app-cards-entry',
  template: `
    <a class="tile" routerLink="/cards">My cards</a>
    <button type="button" class="quiet" role="switch" [attr.aria-checked]="sounds.on()" (click)="sounds.toggle()">
      Sounds and vibration <span aria-hidden="true">{{ sounds.on() ? 'On' : 'Off' }}</span>
    </button>
  `,
  styles: `
    :host {
      display: contents;
    }
    button {
      display: flex;
      flex: 1 1 100%;
      flex-wrap: wrap;
      order: 1; /* below the tiles */
      justify-content: space-between;
      gap: 0 1rem;
      text-align: start;
    }
  `,
})
export class CardsEntry {
  protected readonly sounds = inject(Sounds);
}
