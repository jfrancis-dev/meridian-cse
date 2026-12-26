import { Component, input } from '@angular/core';
import type { Stimulus } from '../../../../shared/question';
import { FigurePicture, inWords } from './figure';

/**
 * The figures of a question, in order, on one row at every size. It has no arrows and no numbers: the row is not always
 * a series, and she could take a number for the count of bars.
 */
@Component({
  imports: [FigurePicture],
  selector: 'app-figure-series',
  host: { class: 'panel' },
  template: `
    @let figures = data().figures;
    @for (figure of figures; track $index) {
      <app-figure role="img" [attr.aria-label]="'Figure ' + ($index + 1) + ' of ' + figures.length + ': ' + inWords(figure)" [data]="figure" />
    }
  `,
  styles: `
    /* The spaces are in px, so that large text does not take the place of the figures. */
    :host {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 6rem);
      justify-content: center;
      gap: 8px;
      padding: 12px;
    }
    app-figure {
      width: 100%;
    }
  `,
})
export class FigureSeries {
  readonly data = input.required<Extract<Stimulus, { kind: 'figure_series' }>['data']>();
  protected readonly inWords = inWords;
}
