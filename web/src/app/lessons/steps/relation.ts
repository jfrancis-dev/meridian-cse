import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface RelationStep {
  prompt: string;
  pair: string;
  /** One is `exact`. The others are too loose, wrong, or run the other way. */
  sentences: { text: string; exact: boolean; feedback: string }[];
  /** `sentence` is the exact sentence with the words of this pair. It `fits` one of them. */
  pairs: { text: string; sentence: string; fits: boolean; feedback: string }[];
}

/** She finds the sentence that links two words exactly, then says of each other pair if it fits that sentence. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-relation',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel">
          <h2>Given pair</h2>
          <p class="pair">{{ step().pair }}</p>
          @if (testing()) {
            <h2>Your sentence</h2>
            <p>{{ exact().text }}</p>
          }
        </div>
      </div>
      <div>
        @if (testing()) {
          <p class="soft">Pair {{ index() + 1 }} of {{ step().pairs.length }}</p>
          <div #card class="card" tabindex="-1">
            <p class="pair">{{ current().text }}</p>
            <p><strong>With this pair:</strong> {{ current().sentence }}</p>
          </div>
          <p>Does the sentence fit?</p>
          <div class="answers">
            @for (answer of answers; track answer.name) {
              <button type="button" class="quiet" [class]="marks.of(answer.name)" [attr.aria-disabled]="judged()" (click)="judge(answer)">{{ answer.name }}</button>
            }
          </div>
        } @else {
          <p>Which sentence says the link exactly?</p>
          <div class="answers sentences">
            @for (sentence of step().sentences; track sentence) {
              <button type="button" class="quiet" [class]="marks.of(sentence.text)" [attr.aria-disabled]="found()" (click)="choose(sentence)">{{ sentence.text }}</button>
            }
          </div>
        }
        <div #after class="after">
          <app-step-reply [reply]="reply()" />
          @if (testing()) {
            @if (judged()) {
              @if (index() === step().pairs.length - 1) {
                <app-next-step />
              } @else {
                <button type="button" (click)="nextPair()">Next pair</button>
              }
            }
          } @else if (found()) {
            <button type="button" (click)="testPairs()">Test the pairs</button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      .pair {
        font-size: 1.125rem;
        font-weight: 650;
      }
      .card p:not(.pair) {
        font-weight: 400;
      }
      .panel .pair + h2 {
        margin-top: 0.75rem;
      }
      .sentences button {
        flex-basis: 100%;
        padding-right: 1.75rem; /* the sign */
        text-align: start;
      }
    `,
  ],
})
export class Relation {
  readonly step = input.required<RelationStep>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  protected readonly answers = [
    { name: 'It fits', fits: true },
    { name: 'It does not fit', fits: false },
  ];
  protected readonly exact = computed(() => this.step().sentences.find(({ exact }) => exact)!); // contents.spec.ts: always one
  /** True once she has found the exact sentence. */
  protected readonly found = signal(false);
  /** The second part: she tests the pairs in that sentence. */
  protected readonly testing = signal(false);
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().pairs[this.index()]!);
  /** True once she has said rightly if the current pair fits. */
  protected readonly judged = signal(false);
  protected readonly marks = new Marks<string>();
  protected readonly reply = signal<Reply>([]);

  protected choose({ text, exact, feedback }: RelationStep['sentences'][number]): void {
    if (this.found()) return;
    this.found.set(exact);
    this.marks.set(text, exact);
    this.answer(exact ? `✓ “${text}”` : `✗ Not “${text}”`, feedback);
  }

  protected testPairs(): void {
    this.testing.set(true);
    this.showCard();
  }

  protected judge({ name, fits }: { name: string; fits: boolean }): void {
    if (this.judged()) return;
    const right = fits === this.current().fits;
    this.judged.set(right);
    this.marks.set(name, right);
    this.answer(right ? `✓ ${name}.` : `✗ Not “${name}”.`, this.current().feedback);
  }

  protected nextPair(): void {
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
    this.reply.set([]);
    afterNextRender(() => this.card()?.nativeElement.focus(), { injector: this.injector });
  }
}
