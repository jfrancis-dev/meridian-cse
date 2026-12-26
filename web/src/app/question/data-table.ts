import { Component, computed, input } from '@angular/core';
import type { Stimulus } from '../../../../shared/question';

/** Numbers are printed as the bank has them: with separators, a year would become "2,024". */
@Component({
  selector: 'app-data-table',
  host: { class: 'panel' },
  template: `
    <table [class.wide]="data().columns.length > 5">
      <caption>{{ data().caption }}</caption>
      <thead>
        <tr>
          @for (column of data().columns; track $index) {
            <th scope="col" [class.number]="numeric()[$index]">{{ column }}</th>
          }
        </tr>
      </thead>
      <tbody>
        @for (row of data().rows; track $index) {
          <tr>
            @for (cell of row; track $index) {
              @if ($first) {
                <th scope="row" [class.number]="numeric()[$index]">{{ cell }}</th>
              } @else {
                <td [class.number]="numeric()[$index]">{{ cell }}</td>
              }
            }
          </tr>
        }
      </tbody>
    </table>
  `,
  styles: `
    /* A safety net for enlarged text. At 375px every table in the bank fits. */
    :host {
      display: block;
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      line-height: 1.35;
    }
    caption {
      padding: 0.75rem;
      text-align: start;
    }
    th,
    td {
      padding: 0.5rem 0.375rem;
      border-top: 1px solid var(--line);
      text-align: start;
      vertical-align: top;
    }
    :is(th, td):first-child {
      padding-left: 0.75rem;
    }
    :is(th, td):last-child {
      padding-right: 0.75rem;
    }
    .wide :is(th, td) {
      padding-inline: 0.25rem;
    }
    .wide :is(th, td):first-child {
      padding-left: 0.5rem;
    }
    .wide :is(th, td):last-child {
      padding-right: 0.5rem;
    }
    thead th {
      vertical-align: bottom;
    }
    tbody th {
      font-weight: 500;
    }
    .number {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class DataTable {
  readonly data = input.required<Extract<Stimulus, { kind: 'table' }>['data']>();

  /** Which columns hold numbers. The whole column lines up, also a "?" for a missing number. */
  protected readonly numeric = computed(() =>
    this.data().columns.map((_, index) => this.data().rows.some((row) => typeof row[index] === 'number')),
  );
}
