import { Component, inject } from '@angular/core';
import { Theme, type ThemeChoice } from './theme';

const choices: { value: ThemeChoice; label: string }[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

@Component({
  selector: 'app-theme-switch',
  template: `
    <fieldset>
      <legend>Appearance</legend>
      @for (item of choices; track item.value) {
        <label>
          <input
            type="radio" name="theme" [value]="item.value" [checked]="theme.choice() === item.value"
            (change)="theme.choose(item.value)"
          />
          {{ item.label }}
        </label>
      }
    </fieldset>
  `,
  styles: `
    fieldset {
      display: flex;
      flex-wrap: wrap;
      column-gap: 1.25rem;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      font-weight: 650;
    }
    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 3rem;
    }
  `,
})
export class ThemeSwitch {
  protected readonly theme = inject(Theme);
  protected readonly choices = choices;
}
