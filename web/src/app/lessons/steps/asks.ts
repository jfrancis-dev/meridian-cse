import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, model, output, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface Ask {
  question: string;
  /** One is `right`. */
  choices: { text: string; right: boolean; feedback: string }[];
}

/** The questions of a puzzle, one after the other, each with its choices. The step beside it draws what she chose. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-asks',
  template: `
    <p class="soft">Part {{ index() + 1 }} of {{ asks().length }}</p>
    <div #card class="card" tabindex="-1">
      <p>{{ current().question }}</p>
    </div>
    <div class="answers">
      @for (choice of current().choices; track choice) {
        <button type="button" class="quiet" [class]="marks.of($index)" [attr.aria-disabled]="found()" (click)="choose($index)">{{ choice.text }}</button>
      }
    </div>
    <div #after class="after">
      <app-step-reply [reply]="reply()" />
      @if (found()) {
        @if (index() === asks().length - 1) {
          <app-next-step />
        } @else {
          <button type="button" (click)="nextPart()">Next part</button>
        }
      }
    </div>
  `,
  styles: puzzleStyles,
})
export class Asks {
  readonly asks = input.required<readonly Ask[]>();
  /** What she chose, right or wrong: the places of the question and of the choice. */
  readonly chose = output<{ ask: number; choice: number }>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  /** The place of the current question. A step can bind it, because nothing else tells it that the next part began. */
  readonly index = model(0);
  protected readonly current = computed(() => this.asks()[this.index()]!);
  /** True once she has found the right choice of the current question. */
  protected readonly found = signal(false);
  protected readonly marks = new Marks<number>();
  protected readonly reply = signal<Reply>([]);

  protected choose(place: number): void {
    if (this.found()) return;
    const { text, right, feedback } = this.current().choices[place]!;
    this.found.set(right);
    this.marks.set(place, right);
    this.reply.set([{ verdict: right ? `✓ ${text}.` : `✗ Not “${text}”.`, why: feedback }]);
    this.chose.emit({ ask: this.index(), choice: place });
    showAfter(this.after, this.injector);
  }

  protected nextPart(): void {
    if (!this.found()) return;
    this.index.update((index) => index + 1);
    this.found.set(false);
    this.marks.clear();
    this.reply.set([]);
    afterNextRender(() => this.card().nativeElement.focus(), { injector: this.injector });
  }
}
