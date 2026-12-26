import { Component, computed, DestroyRef, inject, linkedSignal, output, signal } from '@angular/core';
import { dailyChoices, planSize } from '../../../shared/plan';
import type { Today } from '../../../shared/quiz';
import { Api } from './api';
import { DayPlan } from './day-plan';
import { explain, explanations, type Failure } from './failure';
import { Room } from './room';
import { Session } from './session';

type Choice = (typeof dailyChoices)[number];

const line = 'A change also counts for today.';
const notSaved = (why: string) => `Your choice was not saved. ${why}`;

/** How long she wants to practise each day. A tap saves at once, and the plan of today follows. */
@Component({
  imports: [Room],
  selector: 'app-daily-minutes',
  template: `
    <fieldset>
      <legend>Minutes a day</legend>
      @for (minutes of choices; track minutes) {
        <label>
          <input
            type="radio" name="minutes" [value]="minutes" [checked]="checked() === minutes" (change)="choose(minutes)"
          />
          {{ minutes }}
        </label>
      }
    </fieldset>
    <app-room [texts]="texts" [problems]="problems">
      @if (failure(); as failure) {
        <p class="problem" role="alert">{{ reason(failure) }}</p>
      } @else {
        <p class="soft">{{ line }}</p>
      }
    </app-room>
  `,
  styles: `
    /* As in the theme switch. */
    fieldset {
      display: flex;
      flex-wrap: wrap;
      column-gap: 1.25rem;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      font-weight: 650;
    }
    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 3rem;
    }
  `,
})
export class DailyMinutes {
  private readonly api = inject(Api);
  private readonly plan = inject(DayPlan);
  private readonly session = inject(Session);
  /** Why the choice was not saved, or null on a tap. */
  readonly failed = output<Failure | null>();

  protected readonly choices = dailyChoices;
  protected readonly line = line;
  protected readonly texts = [line];
  protected readonly problems = explanations.map(notSaved);
  protected readonly failure = signal<Failure | null>(null);

  /** What the server has, as far as this screen knows. Null if it can't tell, instead of a value that may be wrong. */
  private readonly saved = linkedSignal<Today | null, Choice | null>({
    source: this.plan.reply,
    computation: (reply, before) =>
      reply ? (dailyChoices.find((minutes) => planSize(minutes) === reply.plan.size) ?? null) : (before?.value ?? null),
  });
  /** Her newest tap, or null when nothing is being saved. */
  private readonly wanted = signal<Choice | null>(null);
  protected readonly checked = computed(() => this.wanted() ?? this.saved());
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected reason(failure: Failure): string {
    return notSaved(explain(failure));
  }

  protected async choose(minutes: Choice): Promise<void> {
    const saving = this.wanted() !== null;
    this.wanted.set(minutes);
    this.tell(null);
    // The save that is running sends this one next. Two at once could arrive in the wrong order.
    if (!saving) await this.save(minutes);
  }

  private async save(minutes: Choice): Promise<void> {
    let changed = false;
    try {
      for (let next: Choice | null = minutes; next !== null; ) {
        const sent: Choice = next;
        await this.api.changeMember({ dailyMinutes: sent });
        this.saved.set(sent);
        changed = true;
        const wanted = this.wanted();
        next = wanted === sent ? null : wanted;
      }
    } catch (error) {
      const failure = this.session.checkAccess(error);
      if (failure && !this.gone) this.tell(failure);
    }
    this.wanted.set(null);
    // Also if only an earlier one of several choices was saved, because the plan has that size now.
    if (changed && !this.gone) void this.plan.load();
  }

  private tell(failure: Failure | null): void {
    this.failure.set(failure);
    this.failed.emit(failure);
  }
}
