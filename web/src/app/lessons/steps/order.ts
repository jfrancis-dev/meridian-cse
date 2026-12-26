import { Component, computed, input, linkedSignal } from '@angular/core';
import { type Ask, Asks } from './asks';
import { puzzleStyles } from './puzzle-styles';

export interface OrderStep {
  prompt: string;
  /** Sentences or clues, shown with the numbers (1), (2)… They keep their places. */
  given?: string[];
  /** The row at the start. '?' is an open place. */
  line: string[];
  /** The `line` of a choice shows what it does to the row, also if it is wrong. Every line has the same number of places. */
  asks: { question: string; choices: (Ask['choices'][number] & { line?: string[] })[] }[];
}

/** She puts parts in order by choosing what comes next, and sees each answer in the row at once. */
@Component({
  imports: [Asks],
  selector: 'app-order',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel" role="group" aria-label="Drawing">
          @for (text of step().given; track $index) {
            <p class="given"><b>({{ $index + 1 }})</b> {{ text }}</p>
          }
          <p class="visually-hidden">{{ words() }}</p>
          <!-- Every line of the step at the same place, so that the row is always as high as its highest one. -->
          <div class="room" aria-hidden="true">
            @for (line of lines(); track $index) {
              <div class="line" [class.unseen]="line !== shown()" [class.unsettled]="missed()">
                @for (part of line; track $index) {
                  <span class="box" [class.open]="part === '?'">{{ part }}</span>
                }
              </div>
            }
          </div>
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
        grid-template-columns: minmax(0, 1fr);
        gap: 0.5rem;
      }
      .line {
        display: flex;
        flex-wrap: wrap;
        align-content: start;
        gap: 0.5rem;
      }
      .unseen {
        visibility: hidden;
      }
      .box {
        min-width: 3rem;
        max-width: 100%;
        padding: 0.25rem 0.5rem;
        border: 2px solid var(--accent);
        border-radius: 0.5rem;
        font-weight: 650;
        text-align: center;
        overflow-wrap: anywhere;
      }
      /* The row that has just changed settles into its place. */
      .line:not(.unseen) .box {
        animation: settle 240ms ease-out;
      }
      @keyframes settle {
        from {
          transform: translateY(-0.375rem);
        }
      }
      .open,
      .unsettled .box {
        border-style: dashed;
      }
    `,
  ],
})
export class Order {
  readonly step = input.required<OrderStep>();

  /** Every different line of the step. */
  protected readonly lines = computed(() => {
    const { line, asks } = this.step();
    const all = [line, ...asks.flatMap(({ choices }) => choices.flatMap((choice) => (choice.line ? [choice.line] : [])))];
    return [...new Map(all.map((line) => [keyOf(line), line])).values()];
  });

  /** The line with which the current question began. */
  private readonly before = linkedSignal(() => this.step().line);
  private readonly line = linkedSignal(() => this.step().line);
  /** True after a wrong choice, until the right one. */
  protected readonly missed = linkedSignal({ source: this.step, computation: () => false });
  protected readonly shown = computed(() => this.lines().find((line) => keyOf(line) === keyOf(this.line())));
  /** What a screen reader says of the row. A comma at the end of a part would be read twice. */
  protected readonly words = computed(
    () => `In order: ${this.line().map((part) => (part === '?' ? 'open' : part.replace(/,$/, ''))).join(', ')}.`,
  );

  protected draw({ ask, choice }: { ask: number; choice: number }): void {
    const { right, line = this.before() } = this.step().asks[ask]!.choices[choice]!;
    this.line.set(line);
    this.missed.set(!right);
    if (right) this.before.set(line);
  }
}

const keyOf = (line: readonly string[]) => line.join('|');
