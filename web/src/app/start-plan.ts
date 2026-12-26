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
 * part is, and a tap before the reply starts the right part once the reply comes.
 */
@Component({
  imports: [BusyLabel, NgComponentOutlet, Room],
  selector: 'app-start-plan',
  template: `
    <div #room class="room part" [attr.data-longest]="longestLabel">
      @if (offer(); as offer) {
        <ng-container [ngComponentOutlet]="offer" />
      } @else if (step()?.kind === 'done') {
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
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    .part {
      min-height: 4.5rem;
    }
    /* As in a button. */
    .part::after {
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
  private readonly reward = injectReward();
  protected readonly opening = inject(Opening);
  protected readonly step = this.plan.step;
  protected readonly busy = computed(() => this.opening.id() === this.id);
  /** The button of the reward while it waits. Not while the start of the plan is running, because she has chosen that. */
  protected readonly offer = computed(() => (this.reward?.state.offers() && !this.busy() ? this.reward.button : null));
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
  /** The longest line, and every message that can take its place. */
  protected readonly lines = [noPlan, ...(this.reward?.state.hints ?? ['']).map((hint) => `${longestLine} ${hint}`)];
  protected readonly problems = [nothingToReview, ...explanations, ...(this.reward?.state.problems ?? [])];
  protected readonly longestLabel = labelOf({ kind: 'diagnostic', open: { id: '', answered: 40, total: 40 } });
  protected readonly label = computed(() => labelOf(this.step()));
  protected readonly line = computed(() => {
    if (this.plan.failure()) return noPlan;
    const reply = this.plan.reply();
    const step = this.step();
    if (!reply || !step) return 'Getting things ready…';
    const line = lineOf(step, reply, !!this.offer(), !this.reward?.state.needsReviews());
    const hint = this.reward?.state.hint();
    return hint ? `${line} ${hint}` : line;
  });

  constructor() {
    const injector = inject(Injector);
    inject(DestroyRef).onDestroy(() => this.opening.release(this.id));
    // It runs before the button that has the focus goes away. What takes its place gets the focus, if nothing else has it.
    effect(() => {
      this.step();
      this.reward?.state.offers();
      const room = this.room().nativeElement;
      if (!room.contains(document.activeElement)) return;
      afterNextRender(
        () => {
          if (document.activeElement === document.body) room.querySelector<HTMLElement>('button, .done')?.focus();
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

/** The longest line below the button. */
const noPlan =
  "Your plan could not load, so this page doesn't know if reviews are due. Try the button again, or start a mixed practice.";

/** What stands below the button for this part of the plan. */
function lineOf(step: Step, { plan, due }: Pick<Today, 'plan' | 'due'>, offered: boolean, othersCanWait: boolean): string {
  if (step.kind === 'done') return `${offered ? 'Done for today. ' : ''}More practice is here if you want it.`;
  const left = `About ${minutesFor(plan.left)} minutes left in today's plan.`;
  if (step.kind === 'diagnostic' && !step.open)
    return `${left} The test has ${diagnosticSize} questions. You can stop at any time and continue later.`;
  const others = step.kind === 'reviews' && othersCanWait ? due - step.count : 0;
  return others > 0 ? `${left} The other ${others === 1 ? 'one' : others} can wait until tomorrow.` : left;
}

/** The longest of these. */
const longestLine = lineOf({ kind: 'diagnostic', open: null }, { plan: { size: 50, left: 50, lessonDone: true }, due: 0 }, false, true);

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
