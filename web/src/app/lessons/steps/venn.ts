import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface VennStep {
  prompt: string;
  facts: [string, string];
  drawing: 'inside' | 'apart';
  /** `inside`: outer, inner, third. `apart`: left, right, third. The third overlaps both. */
  circles: [string, string, string];
  /** Whom one fact promises, and the two circles that person is in. */
  someone: { text: string; in: [number, number] };
  /** The feedback for each place, in the order of the numbers. */
  places: [string, string, string, string, string];
  conclusions: { text: string; must: boolean; feedback: string }[];
}

interface Layout {
  circles: { cx: number; cy: number; rx: number; ry: number }[];
  names: { x: number; y: number; anchor: 'start' | 'middle' | 'end' }[];
  /** The centre of each place, and the circles it is in. */
  places: { x: number; y: number; in: number[] }[];
}

/** Both drawings are 320 wide and 240 high. The names and the places stand clear of the lines. */
export const layouts: Record<VennStep['drawing'], Layout> = {
  inside: {
    circles: [
      { cx: 124, cy: 132, rx: 118, ry: 100 },
      { cx: 112, cy: 106, rx: 94, ry: 62 },
      { cx: 218, cy: 146, rx: 96, ry: 82 },
    ],
    names: [
      { x: 100, y: 22, anchor: 'middle' },
      { x: 104, y: 72, anchor: 'middle' },
      { x: 316, y: 38, anchor: 'end' },
    ],
    places: [
      { x: 60, y: 108, in: [0, 1] },
      { x: 168, y: 115, in: [0, 1, 2] },
      { x: 178, y: 184, in: [0, 2] },
      { x: 276, y: 154, in: [2] },
      { x: 106, y: 198, in: [0] },
    ],
  },
  apart: {
    circles: [
      { cx: 66, cy: 120, rx: 62, ry: 84 },
      { cx: 254, cy: 120, rx: 62, ry: 84 },
      { cx: 160, cy: 120, rx: 92, ry: 72 },
    ],
    names: [
      { x: 4, y: 24, anchor: 'start' },
      { x: 316, y: 24, anchor: 'end' },
      { x: 160, y: 228, anchor: 'middle' },
    ],
    places: [
      { x: 36, y: 120, in: [0] },
      { x: 98, y: 120, in: [0, 2] },
      { x: 160, y: 120, in: [2] },
      { x: 222, y: 120, in: [1, 2] },
      { x: 284, y: 120, in: [1] },
    ],
  },
};

/** "A", "A and B" or "A, B and C". */
const listed = (names: string[], word: 'and' | 'or') =>
  names.length < 2 ? names.join() : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;

/** She finds every place in a drawing where a person can be, then says of each conclusion if it must be true. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-venn',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel">
          <h2>Facts</h2>
          @for (fact of step().facts; track fact) {
            <p>{{ fact }}</p>
          }
          <p><strong>Look for:</strong> {{ step().someone.text }}</p>
        </div>
        <p>{{ inWords() }}</p>
        <div class="drawing" role="group" aria-label="Drawing">
          <svg viewBox="0 0 320 240" aria-hidden="true">
            @for (circle of layout().circles; track circle) {
              <ellipse [attr.cx]="circle.cx" [attr.cy]="circle.cy" [attr.rx]="circle.rx" [attr.ry]="circle.ry" />
            }
            @for (name of layout().names; track name) {
              <text [attr.x]="name.x" [attr.y]="name.y" [attr.text-anchor]="name.anchor">{{ step().circles[$index] }}</text>
            }
          </svg>
          @for (place of places(); track place.number) {
            <button
              type="button"
              class="quiet place"
              [class.found]="place.found"
              [class.missed]="missed() === place.number"
              [style.left]="place.left"
              [style.top]="place.top"
              [attr.aria-label]="place.name"
              [attr.aria-disabled]="allFound()"
              (click)="choose(place)"
            >{{ place.number }}{{ place.found ? '✓' : '' }}</button>
          }
        </div>
      </div>
      <div>
        @if (testing()) {
          <p class="soft">Conclusion {{ index() + 1 }} of {{ step().conclusions.length }}</p>
          <div #card class="card" tabindex="-1">
            <p>{{ current().text }}</p>
          </div>
          <p>Must it be true?</p>
          <div class="answers">
            @for (answer of answers; track answer.name) {
              <button type="button" class="quiet" [class]="marks.of(answer.name)" [attr.aria-disabled]="judged()" (click)="judge(answer)">{{ answer.name }}</button>
            }
          </div>
        } @else {
          <p>Tap each place where this person can be.</p>
        }
        <div #after class="after">
          <app-step-reply [reply]="reply()" />
          @if (testing()) {
            @if (judged()) {
              @if (index() === step().conclusions.length - 1) {
                <app-next-step />
              } @else {
                <button type="button" (click)="nextConclusion()">Next conclusion</button>
              }
            }
          } @else if (allFound()) {
            <button type="button" (click)="testConclusions()">Test the conclusions</button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      .drawing {
        container-type: inline-size;
        position: relative;
        justify-self: center;
        width: min(100%, 18.5rem); /* below it the places would be too small to tap */
        aspect-ratio: 320 / 240;
      }
      @media (min-width: 48rem) {
        .drawing {
          width: min(100%, 26rem);
        }
      }
      /* On a phone on its side the drawing and the answers fit only if the facts stand above both. */
      @media (min-width: 48rem) and (max-height: 30rem) {
        .halves > div:first-child {
          display: contents;
        }
        .panel {
          grid-column: 1 / -1;
        }
        .halves > div:last-child {
          grid-area: 2 / 2 / span 2;
        }
        .drawing {
          width: min(100%, 22rem);
        }
      }
      svg {
        display: block;
        width: 100%;
        height: 100%;
      }
      ellipse {
        fill: none;
        stroke: var(--ink);
        stroke-width: 2.5;
      }
      /* Dashed, so that crossing lines can be told apart. */
      ellipse:nth-of-type(3) {
        stroke-dasharray: 8 5;
      }
      text {
        fill: var(--ink);
        font-size: 18px;
      }
      /* Its size follows the drawing. Its point is the centre, without a transform, because a pressed button uses that. */
      .place {
        position: absolute;
        width: 15cqi;
        min-height: 0;
        margin: -7.5cqi 0 0 -7.5cqi;
        padding: 0;
        aspect-ratio: 1;
        border-radius: 50%;
        font-size: 5.6cqi;
        line-height: 1;
      }
      .place.found {
        border-color: var(--accent);
        background: var(--accent);
        color: var(--on-accent);
        animation: hop 260ms ease-out;
      }
      .place.missed {
        border-style: dashed;
        border-color: var(--problem);
        animation: dip 260ms ease-out;
      }
      /* The conclusions name the places, so they stay easy to read. */
      .place[aria-disabled='true'] {
        opacity: 1;
        cursor: default;
      }
    `,
  ],
})
export class Venn {
  readonly step = input.required<VennStep>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  protected readonly answers = [
    { name: 'Must be true', must: true },
    { name: 'Could be false', must: false },
  ];
  protected readonly layout = computed(() => layouts[this.step().drawing]);
  /** How the circles lie, for who can't see the drawing. */
  protected readonly inWords = computed(() => {
    const [first, second, third] = this.step().circles;
    const both = this.step().drawing === 'inside' ? `“${second}” is inside “${first}”.` : `“${first}” and “${second}” are apart.`;
    return `${both} “${third}” overlaps both.`;
  });
  /** The numbers of the places she has found. */
  private readonly found = signal<readonly number[]>([]);
  protected readonly places = computed(() => {
    const { circles, someone, places } = this.step();
    return this.layout().places.map((place, index) => {
      const number = index + 1;
      const found = this.found().includes(number);
      const outside = circles.filter((_, circle) => !place.in.includes(circle));
      const inside = listed(circles.filter((_, circle) => place.in.includes(circle)), 'and');
      return {
        number,
        found,
        fits: someone.in.every((circle) => place.in.includes(circle)),
        feedback: places[index]!,
        name: `Place ${number}: in ${inside}${outside.length ? `, not in ${listed(outside, 'or')}` : ''}${found ? ', it fits' : ''}`,
        left: `${(place.x / 320) * 100}%`,
        top: `${(place.y / 240) * 100}%`,
      };
    });
  });
  protected readonly allFound = computed(() => this.places().every(({ fits, found }) => fits === found));
  /** The second part: she tests the conclusions. */
  protected readonly testing = signal(false);
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().conclusions[this.index()]!);
  /** True once she has said rightly if the current conclusion must be true. */
  protected readonly judged = signal(false);
  protected readonly marks = new Marks<string>();
  /** The wrong place that she tapped last. */
  protected readonly missed = signal<number | null>(null);
  protected readonly reply = signal<Reply>([]);

  protected choose({ number, fits, found, feedback }: { number: number; fits: boolean; found: boolean; feedback: string }): void {
    if (found || this.allFound()) return;
    this.missed.set(fits ? null : number);
    if (fits) this.found.update((numbers) => [...numbers, number]);
    const more = fits && !this.allFound() ? ' There is another place.' : '';
    this.answer(fits ? `✓ Place ${number} fits.` : `✗ Place ${number} does not fit.`, feedback + more);
  }

  protected testConclusions(): void {
    this.testing.set(true);
    this.showCard();
  }

  protected judge({ name, must }: { name: string; must: boolean }): void {
    if (this.judged()) return;
    const right = must === this.current().must;
    this.judged.set(right);
    this.marks.set(name, right);
    this.answer(right ? `✓ ${name}.` : `✗ Not “${name}”.`, this.current().feedback);
  }

  protected nextConclusion(): void {
    if (!this.judged()) return;
    this.index.update((index) => index + 1);
    this.judged.set(false);
    this.showCard();
  }

  private answer(verdict: string, why: string): void {
    this.reply.set([{ verdict, why }]);
    showAfter(this.after, this.injector);
  }

  private showCard(): void {
    this.marks.clear();
    this.missed.set(null);
    this.reply.set([]);
    afterNextRender(() => this.card()?.nativeElement.focus(), { injector: this.injector });
  }
}
