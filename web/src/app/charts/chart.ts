import { Component, computed, input } from '@angular/core';
import type { Chart as ChartData } from '../../../../shared/question';
import { DataTable } from '../question/data-table';
import { BarsAndLines } from './bars-and-lines';
import { numberText } from './number-text';
import { Pie } from './pie';

const names = { bar: 'Bar chart', line: 'Line chart', pie: 'Pie chart' };

/**
 * A chart with every value printed. A screen reader gets the values as a table, made only from what is sent: no total and
 * no comparison, because those could be the answer.
 */
@Component({
  imports: [BarsAndLines, DataTable, Pie],
  selector: 'app-chart',
  host: { class: 'panel' },
  template: `
    <p>{{ data().caption }}</p>
    <div class="scroll">
      <div class="visually-hidden"><app-data-table [data]="inWords()" /></div>
      @if (data().type === 'pie') {
        <app-pie aria-hidden="true" [data]="data()" />
      } @else {
        <app-bars-and-lines aria-hidden="true" [data]="data()" />
      }
    </div>
  `,
  styles: `
    /* The space is in px, so that large text does not take the place of the drawing. */
    :host {
      display: block;
      padding: 12px;
    }
    p {
      line-height: 1.35;
    }
    /* With enlarged text the drawing scrolls here, and the page does not. */
    .scroll {
      position: relative;
      margin-top: 0.75rem;
      overflow-x: auto;
    }
    app-pie,
    app-bars-and-lines {
      display: block;
      min-width: 18rem;
      line-height: 1.35;
    }
    /* Or Tab stops at the table that nobody sees, because Chrome lets the keyboard scroll it. */
    app-data-table {
      overflow: visible;
    }
  `,
})
export class Chart {
  readonly data = input.required<ChartData>();

  protected readonly inWords = computed(() => {
    const { type, xLabel, yLabel, unit, labels, series } = this.data();
    return {
      caption: `${names[type]} in numbers: ${yLabel}`,
      columns: [xLabel, ...series.map(({ name }) => name)],
      // "minus", because a screen reader may leave out the sign.
      rows: labels.map((label, i) => [label, ...series.map(({ values }) => numberText(values[i]!, unit, 'minus '))]),
    };
  });
}
