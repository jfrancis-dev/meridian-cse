import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

export interface ArgumentStep {
  prompt: string;
  reason: string;
  conclusion: string;
  /** `opposite` is the idea made false. `falls`: the reason then no longer supports the conclusion. */
  ideas: { text: string; opposite: string; falls: boolean; feedback: string }[];
}

/** She makes one hidden idea at a time false, and says if the conclusion stands or falls without it. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-argument',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel">
          <h2>Reason</h2>
          <p>{{ step().reason }}</p>
        </div>
        <div class="panel conclusion" [class.fallen]="judged() && current().falls">
          <div class="title">
            <h2>Conclusion</h2>
            @if (judged()) {
              <p class="outcome">{{ current().falls ? 'It falls' : 'It stands' }}</p>
            }
          </div>
          <p>{{ step().conclusion }}</p>
        </div>
      </div>
      <div>
        <p class="soft">Idea {{ index() + 1 }} of {{ step().ideas.length }}</p>
        <div #card class="card" tabindex="-1">
          <p>{{ current().text }}</p>
          @if (madeFalse()) {
            <p><strong>Made false:</strong> {{ current().opposite }}</p>
          }
        </div>
        @if (madeFalse()) {
          <p>Does the reason still support the conclusion?</p>
          <div class="answers">
            @for (answer of answers; track answer.name) {
              <button type="button" class="quiet" [class]="marks.of(answer.name)" [attr.aria-disabled]="judged()" (click)="judge(answer)">{{ answer.name }}</button>
            }
          </div>
        } @else {
          <button type="button" (click)="makeFalse()">Make it false</button>
        }
        <div #after class="after">
          <app-step-reply [reply]="reply()" />
          @if (judged()) {
            @if (index() === step().ideas.length - 1) {
              <app-next-step />
            } @else {
              <button type="button" (click)="nextIdea()">Next idea</button>
            }
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      .conclusion {
        border-width: 2px;
        transform-origin: 0 0;
        transition: transform 300ms cubic-bezier(0.3, 1.8, 0.6, 1);
      }
      /* A fall is what she looked for and not a mistake, so it has no colour. */
      .fallen {
        border: 2px dashed var(--accent);
        transform: rotate(1deg);
      }
      /* In the row of the heading, so that nothing below it moves. */
      .title {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        column-gap: 1rem;
      }
      .outcome {
        font-weight: 650;
      }
      @media (prefers-reduced-motion: reduce) {
        .fallen {
          transform: none;
        }
      }
    `,
  ],
})
export class Argument {
  readonly step = input.required<ArgumentStep>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild.required<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  protected readonly answers = [
    { name: 'Yes, it stands', falls: false },
    { name: 'No, it falls', falls: true },
  ];
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().ideas[this.index()]!);
  protected readonly madeFalse = signal(false);
  /** True once she has said rightly what happens without the current idea. */
  protected readonly judged = signal(false);
  protected readonly marks = new Marks<string>();
  protected readonly reply = signal<Reply>([]);

  protected makeFalse(): void {
    this.madeFalse.set(true);
    this.focusCard();
  }

  protected judge({ name, falls }: { name: string; falls: boolean }): void {
    if (this.judged()) return;
    const right = falls === this.current().falls;
    this.judged.set(right);
    this.marks.set(name, right);
    this.reply.set([{ verdict: right ? `✓ ${name}.` : `✗ Not “${name}”.`, why: this.current().feedback }]);
    showAfter(this.after, this.injector);
  }

  protected nextIdea(): void {
    if (!this.judged()) return;
    this.index.update((index) => index + 1);
    this.madeFalse.set(false);
    this.judged.set(false);
    this.marks.clear();
    this.reply.set([]);
    this.focusCard();
  }

  private focusCard(): void {
    afterNextRender(() => this.card().nativeElement.focus(), { injector: this.injector });
  }
}
