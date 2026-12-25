import { afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, Injector, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { diagnosticSize } from '../../../shared/picking';
import { minutesFor, type Step } from '../../../shared/plan';
import type { NewSession } from '../../../shared/quiz';
import { DayPlan } from './day-plan';
import type { Failure } from './failure';
import { Opening } from './practice/opening';
import { Problem } from './practice/problem';

/**
 * The main button of Today. It has one job, "do the next part of the plan", so it stays the same element whatever that
 * part is, and a tap before the reply starts the right part once the reply comes.
 */
@Component({
  imports: [Problem],
  selector: 'app-start-plan',
  template: `
    @if (step()?.kind === 'done') {
      <p #done class="done" tabindex="-1">Done for today</p>
    } @else {
      <button #main type="button" [attr.aria-disabled]="opening.id() !== null" (click)="start()">
        {{ busy() ? 'Opening…' : label() }}
      </button>
    }
    <p class="soft" role="status">{{ line() }}</p>
    @if (nothingDue()) {
      <p class="problem" role="alert">There is nothing to review here any more.</p>
    }
    @if (failure(); as failure) {
      <app-problem [failure]="failure" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    /* Room for the longest texts at 375px, so that nothing below moves when the reply comes. */
    button,
    .done,
    .soft {
      min-height: 4.5rem;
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
  private readonly main = viewChild<ElementRef<HTMLElement>>('main');
  private readonly done = viewChild<ElementRef<HTMLElement>>('done');
  protected readonly opening = inject(Opening);
  protected readonly step = this.plan.step;
  protected readonly busy = computed(() => this.opening.id() === this.id);
  protected readonly failure = signal<Failure | null>(null);
  protected readonly nothingDue = signal(false);
  protected readonly label = computed(() => labelOf(this.step()));
  protected readonly line = computed(() => {
    if (this.plan.failure())
      return "Your plan could not load, so this page doesn't know if reviews are due. Try the button again, or start a mixed practice.";
    const reply = this.plan.reply();
    const step = this.step();
    if (!reply || !step) return 'Getting things ready…';
    if (step.kind === 'done') return 'More practice is here if you want it.';
    const left = `About ${minutesFor(reply.plan.left)} minutes left in today's plan.`;
    if (step.kind === 'diagnostic' && !step.open)
      return `${left} The test has ${diagnosticSize} questions. You can stop at any time and continue later.`;
    const others = step.kind === 'reviews' ? reply.due - step.count : 0;
    return others > 0 ? `${left} The other ${others === 1 ? 'one' : others} can wait until tomorrow.` : left;
  });

  constructor() {
    const injector = inject(Injector);
    inject(DestroyRef).onDestroy(() => this.opening.release(this.id));
    // It runs before the button goes away. After that, the focus would be lost.
    effect(() => {
      if (this.step()?.kind === 'done' && this.main()?.nativeElement === document.activeElement)
        afterNextRender(() => this.done()?.nativeElement.focus(), { injector });
    });
  }

  protected async start(): Promise<void> {
    if (this.opening.id() !== null) return;
    this.opening.id.set(this.id);
    this.failure.set(null);
    this.nothingDue.set(false);
    const step = await this.plan.next();
    // She may have left Today in the meantime.
    if (step && this.busy()) await this.begin(step);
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
