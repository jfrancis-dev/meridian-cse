import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The way back, in the first row of a screen (`.top` in styles.css). `.back` there says how it looks. */
@Component({
  imports: [RouterLink],
  selector: 'app-back-link',
  template: `
    <a class="back" [routerLink]="to()" [queryParamsHandling]="keepQuery() ? 'preserve' : null" [attr.aria-label]="'Back to ' + name()"
      ><span aria-hidden="true">← </span>{{ name() }}</a>
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
})
export class BackLink {
  readonly to = input<string | readonly string[]>('/');
  /** What the place is called there. */
  readonly name = input('Today');
  /** Takes the query along, such as the filters of the notebook. */
  readonly keepQuery = input(false);
}
