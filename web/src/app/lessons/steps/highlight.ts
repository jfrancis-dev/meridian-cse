import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface HighlightStep {
  prompt: string;
  /** The text in pieces, in the order of reading. */
  text: string[];
  /** One choice is `right`. `at` is a piece of the text, from 0, that she taps there. `text` is a button below it. */
  asks: { question: string; choices: (({ at: number } | { text: string }) & { right: boolean; feedback: string })[] }[];
}
type Choice = HighlightStep['asks'][number]['choices'][number];

/** She answers by tapping words or sentences in the text itself. What she found stays marked while she uses it. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-highlight',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves three">
      <div>
        <p class="soft">Part {{ index() + 1 }} of {{ step().asks.length }}</p>
        <div #card class="card" tabindex="-1">
          <p>{{ current().question }}</p>
        </div>
      </div>
      <div class="text">
        <div class="panel" role="group" aria-label="Text">
          <p>
            @for (piece of pieces(); track $index) {
              @if (piece.choice; as choice) {
                <button
                  type="button"
                  class="place"
                  [class.marked]="marked() === $index"
                  [class.tried]="tried() === $index"
                  [attr.aria-disabled]="found()"
                  (click)="choose(choice)"
                >
                  @if (marked() === $index) {
                    <span class="visually-hidden">Marked:</span>
                  }
                  {{ piece.text }}
                </button>
              } @else if (piece.isPlace) {
                <span class="place" [class.marked]="marked() === $index">
                  @if (marked() === $index) {
                    <span class="visually-hidden">Marked:</span>
                  }
                  {{ piece.text }}
                </span>
              } @else {
                {{ piece.text }}
              }
              {{ ' ' }}
            }
          </p>
        </div>
      </div>
      <div>
        @if (below().length) {
          <div class="answers">
            @for (choice of below(); track choice) {
              <button type="button" class="quiet" [class]="marks.of(choice)" [attr.aria-disabled]="found()" (click)="choose(choice)">{{ choice.text }}</button>
            }
          </div>
        }
        <div #after class="after">
          <app-step-reply [reply]="reply()" />
          @if (found()) {
            @if (index() === step().asks.length - 1) {
              <app-next-step />
            } @else {
              <button type="button" (click)="nextPart()">Next part</button>
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      /* On a computer the text stands at the left, and the question above the answers. */
      @media (min-width: 48rem) {
        .three {
          grid-template-rows: auto 1fr;
        }
        .text {
          grid-area: 1 / 1 / span 2;
        }
      }
      /* The same box for a button and for a text, in every state, so that no word ever moves. A button puts its text in
         the middle by itself, and with a grid the other one does too. */
      .place {
        position: relative;
        display: inline-grid;
        align-content: center;
        justify-content: start;
        min-width: 44px;
        max-width: 100%;
        min-height: 44px;
        margin: 0.25rem 0;
        padding: 0.25rem 0.375rem;
        border: 2px solid transparent;
        border-radius: 0.5rem;
        background: none;
        box-shadow: none;
        color: inherit;
        font-weight: inherit;
        line-height: 1.5;
        text-align: start;
        vertical-align: baseline;
        overflow-wrap: anywhere;
        transition:
          background-color 200ms,
          color 200ms;
      }
      button.place {
        border-color: var(--control-line);
      }
      /* They only wait for the button that goes on, so they stay easy to read. */
      button.place[aria-disabled='true'] {
        opacity: 1;
        cursor: default;
      }
      button.tried {
        border-style: dashed;
        border-color: var(--problem);
        animation: shake 260ms ease-out;
      }
      .place.marked {
        border-color: var(--accent);
        background: var(--accent);
        color: var(--on-accent);
      }
    `,
  ],
})
export class Highlight {
  readonly step = input.required<HighlightStep>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().asks[this.index()]!);
  /** The pieces of the text. A place is one that some question uses. It has a `choice` while the current one asks for it. */
  protected readonly pieces = computed(() => {
    const { text, asks } = this.step();
    const places = new Set(asks.flatMap(({ choices }) => choices.map(placeOf)));
    return text.map((text, at) => ({
      text,
      isPlace: places.has(at),
      choice: this.current().choices.find((choice) => placeOf(choice) === at),
    }));
  });
  /** The choices that are no places. */
  protected readonly below = computed(() => this.current().choices.filter((choice) => 'text' in choice));
  /** True once she has found the right choice of the current question. */
  protected readonly found = signal(false);
  /** The place that she found. It stays until a question asks for a place again. */
  protected readonly marked = signal<number | null>(null);
  /** The wrong place that she tapped last. */
  protected readonly tried = signal<number | null>(null);
  protected readonly marks = new Marks<Choice>();
  protected readonly reply = signal<Reply>([]);

  protected choose(choice: Choice): void {
    if (this.found()) return;
    const { right, feedback } = choice;
    const place = placeOf(choice);
    this.found.set(right);
    this.marks.set(choice, right);
    this.tried.set(right ? null : place);
    if (right && place !== null) this.marked.set(place);
    this.reply.set([{ verdict: verdictOf(choice), why: feedback }]);
    showAfter(this.after, this.injector);
  }

  protected nextPart(): void {
    if (!this.found()) return;
    this.index.update((index) => index + 1);
    this.found.set(false);
    this.marks.clear();
    this.reply.set([]);
    if (this.current().choices.some((choice) => placeOf(choice) !== null)) this.marked.set(null);
    afterNextRender(() => this.card().nativeElement.focus(), { injector: this.injector });
  }
}

const placeOf = (choice: Choice) => ('at' in choice ? choice.at : null);
/** A place is not repeated, because it can be a whole sentence. */
function verdictOf(choice: Choice): string {
  if ('at' in choice) return choice.right ? '✓ Here it is.' : '✗ Not here.';
  return choice.right ? `✓ ${choice.text}.` : `✗ Not “${choice.text}”.`;
}
