import { Component, computed, input } from '@angular/core';
import type { Chart } from '../../../../shared/question';
import { numberText } from './number-text';

/** How much of the height, in %, stays free for the numbers above, and below if a number stands there. */
const room = 15;

/**
 * Bars, or lines with dots. The first series is filled or solid, the second hollow or dashed. All places are in %, without a
 * `viewBox`, so that the text keeps its size at every width.
 */
@Component({
  selector: 'app-bars-and-lines',
  template: `
    <p>{{ data().yLabel }}</p>
    @if (data().series.length > 1) {
      <ul>
        @for (one of data().series; track $index) {
          <li>
            <svg class="key" [class.second]="$index === 1">
              @if (data().type === 'bar') {
                <rect class="mark" x="25%" y="10%" width="50%" height="80%" />
              } @else {
                <line class="join" x1="0%" y1="50%" x2="100%" y2="50%" />
                <circle class="mark" cx="50%" cy="50%" r="0.3rem" />
              }
            </svg>
            <span>{{ one.name }}</span>
          </li>
        }
      </ul>
    }
    @let plot = drawing();
    <svg class="plot" [class.lines]="data().type === 'line'">
      <line class="zero" x1="0%" x2="100%" [attr.y1]="plot.zero + '%'" [attr.y2]="plot.zero + '%'" />
      @for (join of plot.joins; track $index) {
        <line
          class="join" [class.second]="join.second"
          [attr.x1]="join.x1 + '%'" [attr.y1]="join.y1 + '%'" [attr.x2]="join.x2 + '%'" [attr.y2]="join.y2 + '%'"
        />
      }
      @for (mark of plot.marks; track $index) {
        @if (data().type === 'bar') {
          <rect
            class="mark" [class.second]="mark.second"
            [attr.x]="mark.left + '%'" [attr.width]="mark.width + '%'" [attr.y]="mark.top + '%'" [attr.height]="mark.height + '%'"
          />
        } @else {
          <circle class="mark" [class.second]="mark.second" [attr.cx]="mark.x + '%'" [attr.cy]="mark.y + '%'" r="0.3rem" />
        }
      }
      @for (mark of plot.marks; track $index) {
        <text [attr.x]="mark.x + '%'" [attr.y]="mark.y + '%'" [attr.dy]="mark.below ? '1.4em' : '-0.6em'">{{ mark.text }}</text>
      }
    </svg>
    <div class="labels" [class.turned]="turned()">
      @for (label of data().labels; track $index) {
        <span>{{ label }}</span>
      }
    </div>
    <p class="x">{{ data().xLabel }}</p>
  `,
  styles: `
    ul {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 1.25rem;
      margin: 0.375rem 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .key {
      flex: none;
      width: 2rem;
      height: 1rem;
    }
    /* Visible, because the zero line may stand at the very edge. */
    .plot {
      display: block;
      width: 100%;
      height: 12rem;
      overflow: visible;
    }
    .zero,
    .join,
    .mark {
      stroke: currentColor;
      stroke-width: 2px;
    }
    .zero {
      stroke-width: 1px;
    }
    .mark {
      fill: currentColor;
    }
    .second.mark,
    .second .mark {
      fill: var(--card);
    }
    .second.join,
    .second .join {
      stroke-dasharray: 5 4;
    }
    text {
      fill: currentColor;
      text-anchor: middle;
      font-variant-numeric: tabular-nums;
    }
    /* An edge around the number, so that a line behind it does not make it hard to read. */
    .lines text {
      paint-order: stroke;
      stroke: var(--card);
      stroke-width: 0.25em;
      stroke-linejoin: round;
    }
    .labels {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      justify-items: center;
      align-items: start;
      margin-top: 0.375rem;
      text-align: center;
    }
    /* From the bottom up, with the end of each label at its bar. */
    .turned span {
      writing-mode: vertical-rl;
      rotate: 180deg;
      white-space: nowrap;
    }
    .x {
      margin-top: 0.375rem;
      text-align: center;
    }
  `,
})
export class BarsAndLines {
  readonly data = input.required<Chart>();

  /** Labels stand upright if the longest word, at 0.6em for each letter, is wider than its column at the least width, 18rem. */
  protected readonly turned = computed(() => {
    const { labels } = this.data();
    const longest = Math.max(...labels.flatMap((label) => label.split(' ')).map((word) => word.length));
    return longest * 0.6 > 18 / labels.length;
  });

  protected readonly drawing = computed(() => {
    const { type, unit, labels, series } = this.data();
    const bars = type === 'bar';
    /** With two lines, the number of the lower point stands below it. If they meet, that is the second one. */
    const isBelow = (value: number, i: number, s: number) => {
      if (bars) return value < 0;
      const other = series[1 - s]?.values[i];
      return other !== undefined && (value < other || (value === other && s === 1));
    };
    const all = series.flatMap(({ values }, s) => values.map((value, i) => ({ value, i, s, below: isBelow(value, i, s) })));
    const low = Math.min(0, ...all.map(({ value }) => value));
    const high = Math.max(0, ...all.map(({ value }) => value));
    const height = 100 - room - (all.some(({ below }) => below) ? room : 0);
    const yOf = (value: number) => room + ((high - value) / (high - low || 1)) * height;
    const zero = yOf(0);

    const column = 100 / labels.length;
    /** In parts of the column: where the bar begins, how wide it is, and the middle of its number or point. */
    const placeOf = (s: number) => {
      if (series.length === 1 || !bars) return { start: 0.2, wide: 0.6, middle: 0.5 };
      // The numbers are a little further apart than the bars, or two with three digits would touch.
      return s === 0 ? { start: 0.1, wide: 0.4, middle: 0.25 } : { start: 0.5, wide: 0.4, middle: 0.75 };
    };
    const marks = all.map(({ value, i, s, below }) => {
      const y = yOf(value);
      const { start, wide, middle } = placeOf(s);
      return {
        second: s === 1, below, text: numberText(value, unit, '−'), x: (i + middle) * column, y,
        left: (i + start) * column, width: wide * column, top: Math.min(y, zero), height: Math.abs(y - zero),
      };
    });
    const joins = bars ? [] : marks.flatMap((from, n) => {
      const to = marks[n + 1];
      return to && to.second === from.second ? [{ second: from.second, x1: from.x, y1: from.y, x2: to.x, y2: to.y }] : [];
    });
    return { zero, marks, joins };
  });
}
