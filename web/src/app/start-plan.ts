import { NgComponentOutlet } from '@angular/common';
import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { diagnosticSize } from '../../../shared/picking';
import { minutesFor, type Step } from '../../../shared/plan';
import type { NewSession, Today } from '../../../shared/quiz';
import { BusyLabel } from './busy-label';
import { DayPlan } from './day-plan';
import { explain, explanations, Failure, nothingToReview } from './failure';
import { Opening } from './practice/opening';
import { Room } from './room';
import { injectReward } from './today-entries';

/**
 * The main button of Today. It has one job, "do the next part of the plan", so it stays the same element whatever that
 * part is, and a tap before the reply starts the right part once the reply comes. After the plan come the reviews that are
 * still due.
 */
@Component({
  imports: [BusyLabel, NgComponentOutlet, Room],
  selector: 'app-start-plan',
  template: `
    <div #room class="room part" [attr.data-longest]="longestLabel">
      @if (offer(); as offer) {
        <ng-container [ngComponentOutlet]="offer" />
      } @else if (step()?.kind === 'done' && !reviewsFirst()) {
        <p class="done" tabindex="-1">Done for today</p>
      } @else {
        <button type="button" [attr.aria-disabled]="opening.id() !== null" (click)="start()">
          <app-busy-label [label]="label()" [busy]="busy()" />
        </button>
      }
    </div>
    <app-room [texts]="lines" [problems]="problems">
      <p class="soft" role="status">{{ message() ? '' : line() }}</p>
      @if (message(); as message) {
        <p class="problem" role="alert">{{ message }}</p>
      }
    </app-room>
    @if (reward) {
      <!-- The row of the reward, or its button in the same place. -->
      <div class="room second" [attr.data-longest]="reward.state.longestLabel">
        <div class="room" [class.away]="second()"><ng-container [ngComponentOutlet]="reward.status" /></div>
        @if (second(); as second) {
          <ng-container [ngComponentOutlet]="second" [ngComponentOutletInputs]="{ quiet: true }" />
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    .part {
      min-height: 4.5rem;
    }
    .second {
      min-height: 3.75rem;
    }
    .second::after {
      font-size: 1.125rem;
    }
    /* It keeps its place, or what is below would move. */
    .away {
      visibility: hidden;
    }
    /* As in a button. */
    .part::after,
    .second::after {
      padding: 0.6rem 1.25rem;
      border: 2px solid;
      font-weight: 650;
    }
    .done {
      display: grid;
      align-content: center;
      outline: none; /* it is no control */
      font-size: 1.25rem;
      font-weight: 700;
    }
  `,
})
export class StartPlan {
  private readonly plan = inject(DayPlan);
  private readonly router = inject(Router);
  /** The same for every try. */
  private readonly id = crypto.randomUUID();
  private readonly room = viewChild.required<ElementRef<HTMLElement>>('room');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly reward = injectReward();
  protected readonly opening = inject(Opening);
  protected readonly step = this.plan.step;
  protected readonly busy = computed(() => this.opening.id() === this.id);
  /** The plan is done, and reviews are still due. They keep the place of the main button, whatever else waits. */
  protected readonly reviewsFirst = computed(() => this.step()?.kind === 'done' && (this.plan.reply()?.due ?? 0) > 0);
  private readonly waits = computed(() => (this.reward?.state.offers() ? this.reward.button : null));
  /** The button of the reward while it waits. Not while the start of the plan is running, because she has chosen that. */
  protected readonly offer = computed(() => (this.reviewsFirst() || this.busy() ? null : this.waits()));
  /** The same button, in the place of its row, while the reviews come first. */
  protected readonly second = computed(() => (this.reviewsFirst() ? this.waits() : null));
  private readonly failure = signal<Failure | null>(null);
  private readonly nothingDue = signal(false);
  /** Why the last tap started nothing. It takes the place of the line until the next tap. */
  protected readonly message = computed(() => {
    const failure = this.failure();
    if (this.nothingDue()) return nothingToReview;
    return failure ? explain(failure) : this.reward?.state.problem()?.text;
  });
  /** The code of a failure of the plan or of a button. Today shows it where it moves nothing. */
  readonly code = computed(
    () => (this.failure() ?? this.plan.failure())?.requestId ?? this.reward?.state.problem()?.code,
  );
  /** The longest lines, and every message that can take their place. */
  protected readonly lines = [noPlan, startLine, othersLine(50, 888)];
  protected readonly problems = [nothingToReview, ...explanations, ...(this.reward?.state.problems ?? [])];
  protected readonly longestLabel = labelOf({ kind: 'diagnostic', open: { id: '', answered: 40, total: 40 } });
  protected readonly label = computed(() =>
    this.reviewsFirst() ? `Start reviews (${this.plan.reply()?.due} due)` : labelOf(this.step()),
  );
  protected readonly line = computed(() => {
    if (this.plan.failure()) return noPlan;
    const reply = this.plan.reply();
    const step = this.step();
    if (!reply || !step) return 'Getting things ready…';
    return lineOf(step, reply, !!this.offer(), this.reward?.state.reviewsCanWait() ?? true);
  });

  constructor() {
    const injector = inject(Injector);
    inject(DestroyRef).onDestroy(() => this.opening.release(this.id));
    // It runs before the button that has the focus goes away. What takes its place gets the focus, if nothing else has it.
    effect(() => {
      this.step();
      this.reward?.state.offers();
      const focused = document.activeElement;
      if (!this.host.nativeElement.contains(focused)) return;
      const second = focused?.closest('.second');
      afterNextRender(
        () => {
          if (document.activeElement !== document.body) return;
          const next = second?.querySelector<HTMLElement>('button') ?? this.room().nativeElement.querySelector<HTMLElement>('button, .done');
          next?.focus();
        },
        { injector },
      );
    });
    // The newest message counts.
    effect(() => {
      if (!this.reward?.state.problem()) return;
      this.nothingDue.set(false);
      this.failure.set(null);
    });
  }

  /** Why another button of Today started nothing, or null if it tries again. The room below this button is for both. */
  tell(failure: Failure | null): void {
    this.nothingDue.set(false);
    this.failure.set(failure);
    this.reward?.state.dismiss();
  }

  protected async start(): Promise<void> {
    if (this.opening.id() !== null) return;
    this.opening.id.set(this.id);
    this.tell(null);
    const step = await this.plan.next();
    // She may have left Today in the meantime.
    if (this.busy()) {
      if (step) await this.begin(step);
      else if (!this.plan.failure()) this.failure.set(new Failure('unavailable', null, true)); // it takes too long
    }
    this.opening.release(this.id);
  }

  private async begin(step: Step): Promise<void> {
    switch (step.kind) {
      case 'done':
        return this.reviewsFirst() ? this.open('review', reviewsAtOnce) : undefined;
      case 'reviews':
        return this.open('review', step.count);
      case 'practice':
        return this.open('practice', step.count);
      case 'diagnostic':
        if (!step.open) return this.open('diagnostic', diagnosticSize);
        await this.router.navigate(['/practice', step.open.id]);
        return;
      case 'continue':
        await this.router.navigate(['/practice', step.open.id]);
        return;
      case 'lesson':
        await this.router.navigateByUrl(step.link);
    }
  }

  private async open(kind: NewSession['kind'], count: number): Promise<void> {
    const failure = await this.opening.start(this.id, { kind, count });
    if (kind === 'review' && failure?.code === 'not_found') {
      // An answer that was sent late has just done the last one. The button then offers the next part.
      this.nothingDue.set(true);
      void this.plan.load();
    } else this.failure.set(failure);
  }
}

const noPlan = 'Your plan could not load, so reviews may be due. Try the button again.';
/** Before the starting test. It can take longer than the plan of a day, so it has a time of its own. */
const startLine =
  `${diagnosticSize} questions, about ${minutesFor(diagnosticSize)} minutes. You can stop at any time and continue later.`;
const planLine = (left: number) => `About ${minutesFor(left)} minutes left in today's plan.`;
const othersLine = (left: number, others: number) =>
  `${planLine(left)} The other ${others === 1 ? 'one' : others} can wait until tomorrow.`;

const reviewsAtOnce = 10;
const reviewsLine = `Done for today. Up to ${reviewsAtOnce} reviews at a time.`;

/** What stands below the button for this part of the plan. */
function lineOf(step: Step, { plan, due }: Pick<Today, 'plan' | 'due'>, offered: boolean, othersCanWait: boolean): string {
  if (step.kind === 'done' && due > 0) return reviewsLine;
  if (step.kind === 'done') return `${offered ? 'Done for today. ' : ''}More practice is here if you want it.`;
  if (step.kind === 'diagnostic')
    return step.open
      ? `About ${minutesFor(step.open.total - step.open.answered)} minutes left in the starting test.`
      : startLine;
  const others = step.kind === 'reviews' && othersCanWait ? due - step.count : 0;
  return others > 0 ? othersLine(plan.left, others) : planLine(plan.left);
}

const progressOf = ({ answered, total }: { answered: number; total: number }) => `(${answered} of ${total} answered)`;

function labelOf(step: Step | null): string {
  switch (step?.kind) {
    case 'reviews':
      return `Start ${step.count} ${step.count === 1 ? 'review' : 'reviews'}`;
    case 'diagnostic':
      return step.open ? `Continue the starting test ${progressOf(step.open)}` : 'Take the starting test';
    case 'lesson':
      return step.label;
    case 'continue':
      return `Continue your practice ${progressOf(step.open)}`;
    case 'practice':
      return `Practise ${step.count} ${step.count === 1 ? 'question' : 'questions'}`;
    default:
      return "Start today's plan";
  }
}
