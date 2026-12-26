import { Component, computed, input, signal } from '@angular/core';
import { type Ask, Asks } from './asks';
import { puzzleStyles } from './puzzle-styles';

interface Offer {
  value: number;
  feedback: string;
}

export interface GapsStep {
  prompt: string;
  terms: number[];
  /** What comes after the last term, with its sign. The next number is worked out from it. */
  gap: number;
  /** What she can choose as the next gap, then as the next number. */
  gaps: Offer[];
  next: Offer[];
}

/** She finds the next gap in a row of numbers, drawn as bars, and only then the next number. */
@Component({
  imports: [Asks],
  selector: 'app-gaps',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel" role="group" aria-label="Drawing">
          <p class="visually-hidden">{{ words() }}</p>
          <div class="drawing" aria-hidden="true">
            @for (gap of gaps(); track $index) {
              <div class="gap" [class.next]="$last" [style.grid-column]="$last ? '9 / span 4' : 2 * $index + 2 + ' / span 2'">
                <span>{{ gap.text }}</span>
                <div class="size" [class.hollow]="gap.isGuess" [style.height.rem]="gap.height"></div>
              </div>
            }
            @for (number of numbers(); track $index) {
              <div class="number">{{ number }}</div>
            }
          </div>
        </div>
      </div>
      <div>
        <app-asks [asks]="asks()" (chose)="draw($event)" />
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      /* The columns leave room at the sides, and enlarged text needs all of the width. */
      .panel {
        padding-inline: 0;
      }
      /* Two columns for each number. A gap stands between two numbers, so it begins one column later. Only the last gap
         may have two digits, so it is wider on both sides, but its bar isn't. */
      .drawing {
        display: grid;
        grid-template-columns: repeat(12, minmax(0, 1fr));
        grid-template-rows: 6.5rem auto;
        max-width: 26rem;
        margin-inline: auto;
        text-align: center;
      }
      .gap {
        grid-row: 1;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: center;
      }
      .size {
        flex: none;
        width: 60%;
        background: var(--accent);
        transition: height 300ms cubic-bezier(0.3, 1.5, 0.6, 1);
      }
      .next .size {
        width: 30%;
      }
      .size.hollow {
        border: 2px dashed var(--accent);
        background: none;
      }
      .number {
        grid-row: 2;
        grid-column: span 2;
        padding-top: 0.25rem;
        font-weight: 650;
      }
    `,
  ],
})
export class Gaps {
  readonly step = input.required<GapsStep>();

  protected readonly asks = computed(() => asksOf(this.step()));
  /** The gap that she chose last, right or wrong. */
  private readonly chosen = signal<number | null>(null);
  /** How many questions she has answered rightly. */
  private readonly solved = signal(0);

  private readonly known = computed(() => gapsBetween(this.step().terms));
  /** Each gap with its bar. The largest one that she can see or choose has 5rem, so that the scale never changes. */
  protected readonly gaps = computed(() => {
    const largest = Math.max(...[...this.known(), ...this.step().gaps.map(({ value }) => value)].map(Math.abs));
    return [...this.known(), this.chosen()].map((gap, index) => ({
      text: gap === null ? '?' : signed(gap),
      height: (Math.abs(gap ?? 0) / largest) * 5,
      isGuess: gap !== null && index === this.known().length && this.solved() === 0,
    }));
  });
  protected readonly numbers = computed(() => [...this.step().terms, this.solved() === 2 ? nextNumber(this.step()) : '?']);
  /** What a screen reader says of the drawing. The reply says the rest. */
  protected readonly words = computed(() => {
    const { terms, gap } = this.step();
    const numbers = this.solved() === 2 ? [...terms, nextNumber(this.step())] : terms;
    const gaps = this.solved() > 0 ? [...this.known(), gap] : this.known();
    return `Numbers: ${numbers.join(', ')}. Gaps: ${gaps.map((g) => `${g < 0 ? 'minus' : 'plus'} ${Math.abs(g)}`).join(', ')}.`;
  });

  protected draw({ ask, choice }: { ask: number; choice: number }): void {
    if (ask === 0) this.chosen.set(this.step().gaps[choice]!.value);
    if (this.asks()[ask]!.choices[choice]!.right) this.solved.set(ask + 1);
  }
}

export const gapsBetween = (terms: readonly number[]) => terms.slice(1).map((term, index) => term - terms[index]!);
const nextNumber = ({ terms, gap }: GapsStep) => terms.at(-1)! + gap;
const signed = (gap: number) => `${gap < 0 ? '−' : '+'}${Math.abs(gap)}`;

/** The two questions of the step. */
export function asksOf(step: GapsStep): Ask[] {
  const choicesOf = (offers: Offer[], right: number, name: (value: number) => string) =>
    offers.map(({ value, feedback }) => ({ text: name(value), right: value === right, feedback }));
  return [
    { question: 'Which gap comes next?', choices: choicesOf(step.gaps, step.gap, signed) },
    { question: 'So what is the next number?', choices: choicesOf(step.next, nextNumber(step), String) },
  ];
}
