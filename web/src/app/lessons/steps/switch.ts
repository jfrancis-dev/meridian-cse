import { afterNextRender, Component, computed, ElementRef, inject, Injector, input, signal, viewChild } from '@angular/core';
import { NextStep } from '../next-step';
import { Marks } from './marks';
import { puzzleStyles } from './puzzle-styles';
import { type Reply, StepReply } from './reply';
import { showAfter } from './show-after';

interface Part {
  name: string;
  /** The state that the rule names, and the other one. */
  named: string;
  other: string;
}

/** The rule says: if the first part is in its named state, the second one is too. */
export interface SwitchStep {
  prompt: string;
  rule: string;
  parts: [Part, Part];
  /** The feedback for: both named, only the first (forbidden), only the second, neither. */
  cases: [string, string, string, string];
  /** She sees one part, in its named state or not. */
  sightings: { text: string; part: 0 | 1; named: boolean; feedback: string }[];
}

const unknown = 'Can’t tell';

/** She flips two switches to see which case a rule forbids, then says what one sighting proves. */
@Component({
  imports: [NextStep, StepReply],
  selector: 'app-switch',
  template: `
    <p class="prompt">{{ step().prompt }}</p>
    <div class="halves">
      <div>
        <div class="panel">
          <h2>Rule</h2>
          <p>{{ step().rule }}</p>
        </div>
        <div class="table">
          <table>
            <thead>
              <tr>
                @for (part of step().parts; track $index) {
                  <th scope="col">{{ part.name }}</th>
                }
                <th scope="col">Rule</th>
              </tr>
            </thead>
            <tbody>
              @for (row of rows(); track $index) {
                <tr [class.tried]="row.tried">
                  <td>{{ row.first }}</td>
                  <td>{{ row.second }}</td>
                  <td>{{ row.result }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
      <div>
        @if (testing()) {
          <p class="soft">Sighting {{ index() + 1 }} of {{ step().sightings.length }}</p>
          <div #card class="card" tabindex="-1">
            <p>{{ current().text }}</p>
          </div>
          <p>What does that prove?</p>
          <div class="answers">
            @for (answer of answers(); track answer) {
              <button type="button" class="quiet" [class]="marks.of(answer)" [attr.aria-disabled]="judged()" (click)="judge(answer)">{{ answer }}</button>
            }
          </div>
        } @else {
          <p class="soft">{{ tried().length }} of 4 cases tried</p>
          <div class="answers">
            @for (part of step().parts; track $index) {
              <button type="button" class="quiet switch" (click)="flip($index)">
                <span class="track" [class.named]="named()[$index]" aria-hidden="true"></span>
                <span>{{ part.name }}: {{ named()[$index] ? part.named : part.other }}</span>
              </button>
            }
          </div>
        }
        <div #after class="after">
          <app-step-reply [reply]="reply()" />
          @if (testing()) {
            @if (judged()) {
              @if (index() === step().sightings.length - 1) {
                <app-next-step />
              } @else {
                <button type="button" (click)="nextSighting()">Next sighting</button>
              }
            }
          } @else if (tried().length === 4) {
            <button type="button" (click)="testRule()">Test the rule</button>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    puzzleStyles,
    `
      /* With enlarged text the table scrolls, so that its words stay whole. */
      .table {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
      }
      th,
      td {
        padding: 0.375rem 0.5rem 0.375rem 0;
        border-bottom: 1px solid var(--line);
        text-align: start;
        vertical-align: top;
        transition: color 200ms;
      }
      td {
        color: var(--soft-ink);
      }
      .tried td {
        color: var(--ink);
      }
      .tried td:last-child {
        font-weight: 650;
      }
      @media (min-width: 48rem) {
        th,
        td {
          padding-block: 0.625rem;
        }
      }
      /* The knob is above the text, so that the longest state still fits on one line of a phone. */
      .switch {
        display: grid;
        justify-items: center;
        gap: 0.25rem;
        padding-inline: 0.5rem;
      }
      .track {
        width: 2.75rem;
        height: 1.5rem;
        padding: 0.125rem;
        border: 2px solid var(--control-line);
        border-radius: 1rem;
        transition: background-color 180ms;
      }
      .track::before {
        content: '';
        display: block;
        width: 1rem;
        height: 1rem;
        border-radius: 50%;
        background: var(--ink);
        transition:
          transform 220ms cubic-bezier(0.3, 1.6, 0.6, 1),
          background-color 180ms;
      }
      .track.named {
        border-color: var(--accent);
        background: var(--accent);
      }
      .track.named::before {
        background: var(--on-accent);
        transform: translateX(1.25rem);
      }
    `,
  ],
})
export class Switch {
  readonly step = input.required<SwitchStep>();

  private readonly injector = inject(Injector);
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');
  private readonly after = viewChild.required<ElementRef<HTMLElement>>('after');

  /** For each switch, if it is in its named state. Both start in the other one. */
  protected readonly named = signal<readonly [boolean, boolean]>([false, false]);
  /** The cases that she has made, by their place in `cases`. The one she starts with counts when she comes back to it. */
  protected readonly tried = signal<readonly number[]>([]);
  protected readonly rows = computed(() => {
    const [first, second] = this.step().parts;
    return this.step().cases.map((_, index) => ({
      first: index < 2 ? first.named : first.other,
      second: index % 2 === 0 ? second.named : second.other,
      tried: this.tried().includes(index),
      result: !this.tried().includes(index) ? 'not tried' : index === 1 ? '✗ forbidden' : '✓ allowed',
    }));
  });
  /** The second part: she says what a sighting proves. */
  protected readonly testing = signal(false);
  protected readonly index = signal(0);
  protected readonly current = computed(() => this.step().sightings[this.index()]!);
  /** What a sighting could prove about the part that she doesn't see. */
  protected readonly answers = computed(() => {
    const { name, named, other } = this.step().parts[this.current().part === 0 ? 1 : 0];
    return [`${name}: ${named}`, `${name}: ${other}`, unknown];
  });
  /** Only the first part in its named state, or the second one not in it, leaves one allowed case. */
  private readonly proven = computed(() => {
    const { part, named } = this.current();
    if (part === 0) return named ? this.answers()[0] : unknown;
    return named ? unknown : this.answers()[1];
  });
  /** True once she has said rightly what the current sighting proves. */
  protected readonly judged = signal(false);
  protected readonly marks = new Marks<string>();
  protected readonly reply = signal<Reply>([]);

  protected flip(part: number): void {
    this.named.update(([first, second]) => (part === 0 ? [!first, second] : [first, !second]));
    const [first, second] = this.named();
    const made = (first ? 0 : 2) + (second ? 0 : 1);
    if (!this.tried().includes(made)) this.tried.update((cases) => [...cases, made]);
    this.answer(made === 1 ? '✗ Forbidden.' : '✓ Allowed.', this.step().cases[made]!);
  }

  protected testRule(): void {
    this.testing.set(true);
    this.showCard();
  }

  protected judge(name: string): void {
    if (this.judged()) return;
    const right = name === this.proven();
    this.judged.set(right);
    this.marks.set(name, right);
    this.answer(right ? `✓ ${name}.` : `✗ Not “${name}”.`, this.current().feedback);
  }

  protected nextSighting(): void {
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
