import { Component, inject } from '@angular/core';
import { Sounds } from './sounds';

/** The switch for sounds and vibration, on the screen with the settings. */
@Component({
  selector: 'app-sounds-setting',
  template: `
    <button type="button" class="quiet" role="switch" [attr.aria-checked]="sounds.on()" (click)="sounds.toggle()">
      Sounds and vibration <span aria-hidden="true">{{ sounds.on() ? 'On' : 'Off' }}</span>
    </button>
  `,
  styles: `
    :host {
      display: grid;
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
export class SoundsSetting {
  protected readonly sounds = inject(Sounds);
}
