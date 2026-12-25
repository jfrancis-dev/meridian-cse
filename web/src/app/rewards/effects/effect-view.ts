import { afterRenderEffect, Component, computed, ElementRef, input, viewChild } from '@angular/core';
import type { Effect } from './choose-effect';

export interface Shown {
  effect: Effect;
  /** The option she tapped, if it is still on the page. */
  option: Element | null;
}

/** The colour of an effect says what happened. The others are in the accent colour. */
const tones: Partial<Record<Effect['kind'], 'right' | 'gold' | 'quiet'>> = {
  correct: 'right', cracked: 'right', mastered: 'gold', levelUp: 'gold', missed: 'quiet',
};

/** False if she asked her phone for less motion. */
export const mayMove = () => !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Draws the current effect over the page. It never takes a tap or the focus. Each animation has only a `from`, so
 * without motion the finished picture stands there at once.
 */
@Component({
  selector: 'app-effect-view',
  template: `
    @if (shown()?.effect?.size === 'big') {
      <div class="veil"></div>
    }
    <!-- Always there, or a screen reader would miss the first text. -->
    <div class="place" aria-live="polite">
      @for (item of items(); track item) {
        @let effect = item.effect;
        <div [class]="effect.size" [attr.data-tone]="tones[effect.kind]">
          <svg viewBox="0 0 60 80" aria-hidden="true">
            @switch (effect.kind) {
              @case ('correct') {
                <circle class="full" cx="30" cy="40" r="28" />
                <path class="sign" d="M17 41l9 10 17-21" />
              }
              @case ('mastered') {
                <g class="gold">
                  <path style="--x: -40px; --y: -30px" d="M2 2h32l-6 36-26-8z" />
                  <path style="--x: 40px; --y: -36px" d="M34 2h24v44l-30-8z" />
                  <path style="--x: 36px; --y: 34px" d="M58 46v32H22l6-40z" />
                  <path style="--x: -38px; --y: 38px" d="M22 78H2V30l26 8z" />
                </g>
                <path class="star" [attr.d]="star" />
              }
              @case ('levelUp') {
                <circle class="full" cx="30" cy="40" r="28" />
                <path class="sign" d="M30 56V26M18 37l12-12 12 12" />
              }
              @case ('missed') {
                <rect class="card" x="3" y="3" width="54" height="74" rx="7" />
                <path class="line" [attr.d]="star" />
              }
              @case ('cracked') {
                <rect class="card" x="3" y="3" width="54" height="74" rx="7" />
                @for (crack of cracks.slice(0, effect.cracks); track crack) {
                  <path class="line" [attr.d]="crack" />
                }
              }
              @default {
                <circle class="full" cx="30" cy="40" r="28" />
                <path class="star" [attr.d]="star" />
              }
            }
          </svg>
          @if (effect.texts.length > 0) {
            <div>
              @for (text of effect.texts; track text) {
                <p>{{ text }}</p>
              }
            </div>
          }
          @if (effect.xp > 0) {
            <span #points class="points" aria-hidden="true">+{{ effect.xp }} XP</span>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 10;
      overflow: hidden;
      pointer-events: none;
    }
    .veil {
      position: absolute;
      inset: 0;
      background: color-mix(in srgb, var(--accent) 14%, transparent);
      animation: appear 200ms ease-out;
    }
    .place {
      position: relative;
      display: grid;
      justify-items: center;
      padding: calc(env(safe-area-inset-top) + 0.75rem) 1rem 0;
    }
    .small,
    .medium,
    .big {
      --tone: var(--accent);
      display: flex;
      align-items: center;
      gap: 0.6rem;
      max-width: 100%;
      padding: 0.4rem 1rem;
      border: 2px solid var(--tone);
      border-radius: 1.5rem;
      background: var(--card);
      color: var(--ink);
      font-weight: 650;
      line-height: 1.3;
      animation: drop 180ms ease-out;
    }
    [data-tone='right'] {
      --tone: var(--right);
    }
    [data-tone='gold'] {
      --tone: var(--gold);
    }
    [data-tone='quiet'] {
      --tone: var(--soft-ink);
    }
    .medium {
      padding: 0.6rem 1.4rem;
      font-size: 1.25rem;
    }
    .big {
      flex-direction: column;
      margin-top: 4vh;
      padding: 1rem 2rem;
      font-size: 1.5rem;
      text-align: center;
      animation-name: grow;
    }
    svg {
      flex: none;
      height: 2rem;
      overflow: visible;
    }
    .medium svg {
      height: 3rem;
    }
    .big svg {
      height: min(8rem, 22vh);
    }
    .points {
      padding: 0.1rem 0.6rem;
      border-radius: 1rem;
      background: var(--tone);
      color: var(--on-accent);
      white-space: nowrap;
    }
    .full {
      fill: var(--tone);
    }
    .card {
      fill: var(--page);
      stroke: var(--tone);
      stroke-width: 4;
    }
    .line,
    .sign {
      fill: none;
      stroke: var(--tone);
      stroke-width: 4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .sign {
      stroke: var(--on-accent);
      stroke-width: 6;
    }
    .star {
      fill: var(--on-accent);
    }
    .gold path {
      fill: var(--gold);
      stroke: var(--card);
      stroke-width: 1.5;
      stroke-linejoin: round;
      animation: piece 600ms ease-out;
    }
    .gold path:nth-child(even) {
      fill-opacity: 0.75;
    }
    .gold + .star {
      animation: appear 700ms ease-in;
    }
    @keyframes appear {
      from {
        opacity: 0;
      }
    }
    @keyframes drop {
      from {
        transform: translateY(-1rem);
        opacity: 0;
      }
    }
    @keyframes grow {
      from {
        transform: scale(0.7);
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
export class EffectView {
  readonly shown = input<Shown | null>(null);
  /** A list, so that each effect gets new elements and its animations start again. */
  protected readonly items = computed(() => [this.shown()].filter((shown) => shown !== null));
  private readonly points = viewChild<ElementRef<HTMLElement>>('points');

  protected readonly tones = tones;
  protected readonly star = 'M30 25l4.5 9.5 10.5 1.5-7.5 7.3 1.8 10.4L30 48.8l-9.3 4.9 1.8-10.4L15 36l10.5-1.5z';
  protected readonly cracks = ['M36 5l-9 17 8 10-6 9', 'M29 41l10 12-7 9 5 13', 'M29 41l-11 3-4 10-9 3'];

  constructor() {
    // The points fly from the option to their place.
    afterRenderEffect(() => {
      const points = this.points()?.nativeElement;
      const option = this.shown()?.option;
      if (!points || !option || !mayMove()) return;
      const [from, to] = [option.getBoundingClientRect(), points.getBoundingClientRect()];
      const x = from.left + from.width / 2 - to.left - to.width / 2;
      const y = from.top + from.height / 2 - to.top - to.height / 2;
      points.animate?.({ transform: [`translate(${x}px, ${y}px)`, 'none'] }, { duration: 500, easing: 'ease-out' });
    });
  }
}
