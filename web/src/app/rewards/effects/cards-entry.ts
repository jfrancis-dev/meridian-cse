import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sounds } from './sounds';

/** The part of Today that leads to her cards and holds the switch for the sounds. */
@Component({
  imports: [RouterLink],
  selector: 'app-cards-entry',
  template: `
    <a routerLink="/cards">My cards</a>
    <button type="button" class="quiet" role="switch" [attr.aria-checked]="sounds.on()" (click)="sounds.toggle()">
      Sounds and vibration <span aria-hidden="true">{{ sounds.on() ? 'On' : 'Off' }}</span>
    </button>
  `,
  styles: `
    :host {
      display: grid;
      gap: 1.25rem;
    }
    button {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 0 1rem;
      text-align: start;
    }
  `,
})
export class CardsEntry {
  protected readonly sounds = inject(Sounds);
}
