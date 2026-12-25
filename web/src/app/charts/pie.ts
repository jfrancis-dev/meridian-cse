import { Component, computed, input } from '@angular/core';
import type { Chart } from '../../../../shared/question';
import { numberText } from './number-text';

/** The radius, in rem. */
const radius = 4;

/** A place on the circle, `part` of the way around it, clockwise from 12 o'clock. */
const directionAt = (part: number) => ({ sin: Math.sin(part * 2 * Math.PI), cos: Math.cos(part * 2 * Math.PI) });
const pointAt = (part: number) => {
  const { sin, cos } = directionAt(part);
  return `${(sin * radius).toFixed(4)} ${(-cos * radius).toFixed(4)}`;
};

/** Slices with their true angles, in the bank's order. Name and number stand outside, beside the middle of their slice. */
@Component({
  selector: 'app-pie',
  template: `
    <p>{{ data().yLabel }}</p>
    <div class="box">
      <svg viewBox="-9 -7.5 18 15">
        @for (slice of slices(); track $index) {
          <path [attr.d]="slice.path" />
        }
      </svg>
      @for (slice of slices(); track $index) {
        <span class="label" [style.--sin]="slice.sin" [style.--cos]="slice.cos">{{ slice.label }}<br />{{ slice.text }}</span>
      }
    </div>
  `,
  styles: `
    .box {
      position: relative;
      width: 18rem;
      height: 15rem;
      margin-inline: auto;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    path {
      fill: var(--muted);
      stroke: currentColor;
      stroke-width: 2px;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
    }
    /* A point just outside the circle. The label stands on the side of it that looks away from the circle. */
    .label {
      position: absolute;
      left: calc(50% + var(--sin) * 4.75rem);
      top: calc(50% - var(--cos) * 4.75rem);
      translate: calc(-50% + var(--sin) * 50%) calc(-50% - var(--cos) * 50%);
      text-align: center;
      white-space: nowrap;
    }
  `,
})
export class Pie {
  readonly data = input.required<Chart>();

  protected readonly slices = computed(() => {
    const { labels, series, unit } = this.data();
    const values = series[0]!.values; // the schema refuses a chart without one
    const total = values.reduce((sum, value) => sum + value, 0);
    let before = 0;
    return values.map((value, i) => {
      const [from, to] = [before / total, (before + value) / total];
      before += value;
      const large = to - from > 0.5 ? 1 : 0;
      return {
        path: `M 0 0 L ${pointAt(from)} A ${radius} ${radius} 0 ${large} 1 ${pointAt(to)} Z`,
        label: labels[i], text: numberText(value, unit, '−'), ...directionAt((from + to) / 2),
      };
    });
  });
}
