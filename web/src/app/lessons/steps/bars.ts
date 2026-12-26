import { Component, computed, input, linkedSignal } from '@angular/core';
import { Room } from '../../room';
import { type Ask, Asks } from './asks';
import { puzzleStyles } from './puzzle-styles';

export interface Bar {
  text: string;
  /** Its length, compared with the other bars of the step. 0 leaves its place empty. */
  size: number;
  pieces: number;
  /** How many pieces are filled. It may be a fraction, so that the filled part ends inside a piece. */
  filled: number;
}

export interface BarsStep {
  prompt: string;
  bars: Bar[];
  /** The `bars` of a choice show what it means, also if it is wrong. Every drawing has the same number of bars. */
  asks: { question: string; choices: (Ask['choices'][number] & { bars?: Bar[] })[] }[];
}

/** She answers questions about bars that are cut into equal pieces, and sees each answer drawn. */
@Component({
  imports: [Asks, Room],
  selector: 'app-bars',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel" role="group" aria-label="Drawing">
          @for (bar of shown(); track $index) {
            <div>
              <app-room [texts]="textsAt()[$index]!">
                <p>{{ bar.text }}</p>
              </app-room>
              @if (bar.words) {
                <p class="visually-hidden">{{ bar.words }}</p>
              }
              <div class="strip" aria-hidden="true" [style.width.%]="bar.width" [style.--pieces]="bar.fills.length">
                @for (fill of bar.fills; track $index) {
                  <div class="piece"><div class="fill" [style.width.%]="fill"></div></div>
                }
              </div>
            </div>
          }
        </div>
      </div>
      <div>
        <app-asks [asks]="step().asks" (chose)="draw($event)" />
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      .panel {
        display: grid;
        gap: 0.5rem;
      }
      /* The edges of two neighbours lie on each other, so that all pieces are equal. */
      .strip {
        display: grid;
        grid-template-columns: repeat(var(--pieces), minmax(0, 1fr));
        height: 1.25rem;
        padding-inline-start: 2px;
        transition: width 350ms ease-out;
      }
      .piece {
        margin-inline-start: -2px;
        padding: 2px;
        border: 2px solid var(--accent);
      }
      .fill {
        height: 100%;
        background: var(--accent);
        transition: width 350ms ease-out;
      }
      @media (min-width: 48rem) {
        .panel {
          gap: 0.75rem;
        }
        .strip {
          height: 2rem;
        }
      }
    `,
  ],
})
export class Bars {
  readonly step = input.required<BarsStep>();

  /** Every drawing of the step. */
  private readonly drawings = computed(() => {
    const { bars, asks } = this.step();
    return [bars, ...asks.flatMap(({ choices }) => choices.flatMap((choice) => (choice.bars ? [choice.bars] : [])))];
  });
  /** The longest bar of the whole step, so that the scale never changes. */
  private readonly longest = computed(() => Math.max(...this.drawings().flat().map(({ size }) => size)));
  /** Every text that each bar can have, so that nothing below it moves. */
  protected readonly textsAt = computed(() =>
    this.step().bars.map((_, place) => [...new Set(this.drawings().map((bars) => bars[place]!.text))]),
  );

  /** The drawing with which the current question began. */
  private readonly before = linkedSignal(() => this.step().bars);
  private readonly bars = linkedSignal(() => this.step().bars);
  protected readonly shown = computed(() =>
    this.bars().map(({ text, size, pieces, filled }) => ({
      text,
      words: wordsFor(pieces, filled),
      width: (size / this.longest()) * 100,
      /** How much of each piece is filled, in percent. */
      fills: size === 0 ? [] : Array.from({ length: pieces }, (_, piece) => Math.min(Math.max(filled - piece, 0), 1) * 100),
    })),
  );

  protected draw({ ask, choice }: { ask: number; choice: number }): void {
    const { right, bars = this.before() } = this.step().asks[ask]!.choices[choice]!;
    this.bars.set(bars);
    if (right) this.before.set(bars);
  }
}

/** What a screen reader says of the pieces. */
function wordsFor(pieces: number, filled: number): string | null {
  if (pieces === 1) return null;
  return Number.isInteger(filled)
    ? `${filled} of ${pieces} equal pieces filled`
    : `Cut into ${pieces} equal pieces. The filled part ends inside a piece.`;
}
