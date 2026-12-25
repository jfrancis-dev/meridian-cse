import { Component, computed, input } from '@angular/core';
import type { MistakeCard } from '../../../../shared/mistakes';

/** What a card in play is called after 0 to 3 correct reviews in a row. */
export const stages = ['New', 'Cracked', 'Cracked twice', 'Nearly broken'];
export const star = 'M30 25l4.5 9.5 10.5 1.5-7.5 7.3 1.8 10.4L30 48.8l-9.3 4.9 1.8-10.4L15 36l10.5-1.5z';
const cracks = ['M36 5l-9 17 8 10-6 9', 'M29 41l10 12-7 9 5 13', 'M29 41l-11 3-4 10-9 3'];

/** How a card looks. A number is that of its cracks, and its place in `stages`. */
export type Stage = number | 'gold' | 'withdrawn';

export function stageOf({ state, streak }: Pick<MistakeCard, 'state' | 'streak'>): Stage {
  if (state === 'mastered') return 'gold';
  if (state === 'retired') return 'withdrawn';
  return Math.min(Math.max(streak, 0), 3);
}

/**
 * The drawing of a mistake as a card: whole, with cracks, gold or withdrawn. The words stand beside it, so screen readers
 * skip it. The parent sets the height, and `--tone` for lines in another colour.
 */
@Component({
  selector: 'app-card-art',
  template: `
    <svg viewBox="0 0 60 80" aria-hidden="true">
      @if (stage() === 'gold') {
        <g class="gold" [class.animated]="animated()">
          <path style="--x: -40px; --y: -30px" d="M2 2h32l-6 36-26-8z" />
          <path style="--x: 40px; --y: -36px" d="M34 2h24v44l-30-8z" />
          <path style="--x: 36px; --y: 34px" d="M58 46v32H22l6-40z" />
          <path style="--x: -38px; --y: 38px" d="M22 78H2V30l26 8z" />
        </g>
        <path class="star" [attr.d]="star" />
      } @else {
        <rect class="card" [class.withdrawn]="stage() === 'withdrawn'" x="3" y="3" width="54" height="74" rx="7" />
        @for (line of lines(); track line) {
          <path class="line" [attr.d]="line" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: block;
      aspect-ratio: 3 / 4;
    }
    svg {
      display: block;
      height: 100%;
      overflow: visible;
    }
    .card {
      fill: var(--page);
      stroke: var(--tone, var(--ink));
      stroke-width: 4;
    }
    .withdrawn {
      stroke-dasharray: 7 6;
    }
    .line {
      fill: none;
      stroke: var(--tone, var(--ink));
      stroke-width: 4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .star {
      fill: var(--on-accent);
    }
    .gold path {
      fill: var(--gold);
      stroke: var(--card);
      stroke-width: 1.5;
      stroke-linejoin: round;
    }
    .gold path:nth-child(even) {
      fill-opacity: 0.75;
    }
    .animated path {
      animation: piece 600ms ease-out;
    }
    .animated + .star {
      animation: appear 700ms ease-in;
    }
    @keyframes appear {
      from {
        opacity: 0;
      }
    }
    @keyframes piece {
      from {
        transform: translate(var(--x), var(--y)) rotate(40deg);
        opacity: 0;
      }
    }
  `,
})
export class CardArt {
  readonly stage = input<Stage>(0);
  /** The four gold pieces come together. */
  readonly animated = input(false);
  protected readonly star = star;
  /** A whole card has the star. */
  protected readonly lines = computed(() => {
    const stage = this.stage();
    if (typeof stage !== 'number') return [];
    return stage === 0 ? [star] : cracks.slice(0, stage);
  });
}
