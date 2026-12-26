import { Component, computed, input } from '@angular/core';
import type { Figure } from '../../../../shared/question';

/** What the drawing shows, for screen readers: "dot at top left, 1 bar". Never more than that, or it could tell the rule. */
export const inWords = ({ dot, bars }: Figure): string =>
  `dot at ${dot.replace('-', ' ')}, ${bars} ${bars === 1 ? 'bar' : 'bars'}`;

/** One figure: a frame, a dot in a corner and upright bars. The words stand beside it, so screen readers skip it. */
@Component({
  selector: 'app-figure',
  template: `
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <rect class="frame" x="1.5" y="1.5" width="97" height="97" rx="6" />
      <circle [attr.cx]="dot().x" [attr.cy]="dot().y" r="8" />
      @for (x of bars(); track x) {
        <rect class="bar" [attr.x]="x" y="30" width="5" height="40" />
      }
    </svg>
  `,
  styles: `
    /* This is its size in an option. A row of figures sets its own. */
    :host {
      display: block;
      width: min(100%, 4.5rem);
    }
    svg {
      display: block;
      width: 100%;
      fill: currentColor;
    }
    .frame {
      fill: none;
      stroke: currentColor;
      stroke-width: 3;
    }
  `,
})
export class FigurePicture {
  readonly data = input.required<Figure>();

  protected readonly dot = computed(() => {
    const { dot } = this.data();
    return { x: dot.endsWith('left') ? 14 : 86, y: dot.startsWith('top') ? 14 : 86 };
  });
  /** The left side of each bar. Their middles are 10 apart, so that up to 6 bars never touch the dot. */
  protected readonly bars = computed(() => {
    const { bars } = this.data();
    return Array.from({ length: bars }, (_, i) => 47.5 + (i - (bars - 1) / 2) * 10);
  });
}
