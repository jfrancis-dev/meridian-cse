import { Component, inject } from '@angular/core';
import { Theme, type ThemeChoice } from './theme';

const choices: { value: ThemeChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

@Component({
  selector: 'app-theme-switch',
  host: { class: 'panel' },
  template: `
    <fieldset class="choices">
      <legend>Appearance</legend>
      <div>
        @for (item of choices; track item.value) {
          <label>
            <input
              type="radio" name="theme" [value]="item.value" [checked]="theme.choice() === item.value"
              (change)="theme.choose(item.value)"
            />
            {{ item.label }}
          </label>
        }
      </div>
    </fieldset>
  `,
  styles: `
    :host {
      display: block;
      padding: 1rem;
    }
  `,
})
export class ThemeSwitch {
  protected readonly theme = inject(Theme);
  protected readonly choices = choices;
}
