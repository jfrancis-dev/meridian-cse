import { Component, computed, input } from '@angular/core';
import { stickers, type Paper, type Shape } from '../../../../shared/chest';
import { star } from '../mistakes/card-art';

const circle = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const papers: Record<Paper, string> = {
  lined: [28, 40, 52, 64, 76].map((y) => `M12 ${y}h72`).join(''),
  grid: [24, 36, 48, 60, 72].map((at) => `M12 ${at}h72M${at} 12v72`).join(''),
  dotted: [24, 36, 48, 60, 72].flatMap((y) => [24, 36, 48, 60, 72].map((x) => circle(x, y, 0.6))).join(''),
};

interface Drawing {
  /** The dark shape. */
  body: string;
  /** Dark lines beside it. */
  lines?: string;
  /** Light lines on it. */
  marks?: string;
  /** Moves a drawing that was made for another picture. */
  place?: string;
}
const drawings: Record<Shape, Drawing> = {
  star: { body: star, place: 'translate(48 49) scale(1.5) translate(-30 -39)' },
  heart: { body: 'M48 71C30 59 25 50 25 41a11.500 11.500 0 0 1 23-3a11.500 11.500 0 0 1 23 3c0 9-5 18-23 30z', marks: 'M32 41a5 5 0 0 1 4-5' },
  flower: {
    body: [0, 1, 2, 3, 4, 5].map((n) => circle(48 + 14 * Math.sin((n * Math.PI) / 3), 48 - 14 * Math.cos((n * Math.PI) / 3), 8.5)).join(''),
    marks: circle(48, 48, 6),
  },
  moon: { body: 'M54 25a24 24 0 1 0 18 33a20 20 0 0 1-18-33z', lines: 'M69 29v8M65 33h8' },
  leaf: { body: 'M30 68C24 42 42 27 70 26C72 54 56 72 30 68z', marks: 'M37 60L60 36M46 50V39M46 50H57', lines: 'M30 68l-5 5' },
  cup: { body: 'M27 42h34v14a13 13 0 0 1-13 13h-8a13 13 0 0 1-13-13z', lines: 'M61 46h4a6.500 6.500 0 0 1 0 13h-5M38 35c-3-4 3-6 0-10M50 35c-3-4 3-6 0-10' },
  cat: { body: 'M26 27l12 9h20l12-9v26a22 17 0 0 1-44 0z', marks: 'M38 48v3M58 48v3M45 57q1.500 3 3 0q1.500 3 3 0' },
  plane: { body: 'M22 47L74 26L60 70L46 58L42 70L38 54z', marks: 'M46 58L68 33L38 54' },
};

/** A sticker of the app on its paper, a little askew. Its name stands beside it, so screen readers skip it. */
@Component({
  selector: 'app-sticker-art',
  template: `
    <svg viewBox="0 0 96 96" aria-hidden="true">
      @if (drawn(); as drawn) {
        <rect x="8" y="8" width="80" height="80" rx="8" />
        <path class="paper" [attr.d]="drawn.paper" />
        <g [attr.transform]="drawn.place">
          <path class="edge" [attr.d]="drawn.body + (drawn.lines ?? '')" />
          <path class="body" [attr.d]="drawn.body" />
          <path class="lines" [attr.d]="drawn.lines" />
          <path class="marks" [attr.d]="drawn.marks" />
        </g>
      }
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 5.5rem;
      height: 5.5rem;
      margin: 0.25rem;
      transform: rotate(-4deg);
      overflow: visible;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    rect {
      fill: var(--page);
      stroke: var(--control-line);
      stroke-width: 1.5;
    }
    path {
      fill: none;
    }
    .paper {
      stroke: var(--control-line);
      stroke-opacity: 0.5;
    }
    /* The white edge of a sticker. */
    .edge {
      fill: var(--card);
      stroke: var(--card);
      stroke-width: 9;
    }
    .body {
      fill: var(--accent);
    }
    .lines {
      stroke: var(--accent);
      stroke-width: 3;
    }
    .marks {
      stroke: var(--on-accent);
      stroke-width: 2.5;
    }
  `,
})
export class StickerArt {
  /** Its id. One that the app doesn't know leaves the picture empty. */
  readonly sticker = input.required<string>();
  protected readonly drawn = computed(() => {
    const sticker = stickers.find(({ id }) => id === this.sticker());
    return sticker && { ...drawings[sticker.shape], paper: papers[sticker.paper] };
  });
}
