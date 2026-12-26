import { Component, computed, DestroyRef, inject, output, signal } from '@angular/core';
import { dailyChoices } from '../../../shared/plan';
import { Api } from './api';
import { DayPlan, type Minutes } from './day-plan';
import { type Failure, nextTries, whatNow } from './failure';
import { Room } from './room';
import { Session } from './session';

const line = 'A change also counts for today, and what you have done still counts.';
const notSaved = (why: string) => `Your choice was not saved. ${why}`;

/** How long she wants to practise each day. A tap saves at once, and Today follows. */
@Component({
  imports: [Room],
  selector: 'app-daily-minutes',
  host: { class: 'panel' },
  template: `
    <fieldset class="choices">
      <legend>Minutes a day</legend>
      <div>
        @for (minutes of choices; track minutes) {
          <label>
            <input
              type="radio" name="minutes" [value]="minutes" [checked]="checked() === minutes" (change)="choose(minutes)"
            />
            {{ minutes }}
          </label>
        }
      </div>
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
    :host {
      display: grid;
      gap: 0.75rem;
      padding: 1rem;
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
  protected readonly problems = nextTries.map(notSaved);
  protected readonly failure = signal<Failure | null>(null);

  /** Her newest tap, or null when nothing is being saved. */
  private readonly wanted = signal<Minutes | null>(null);
  protected readonly checked = computed(() => this.wanted() ?? this.plan.minutes());
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  protected reason(failure: Failure): string {
    return notSaved(whatNow(failure));
  }

  protected async choose(minutes: Minutes): Promise<void> {
    const saving = this.wanted() !== null;
    this.wanted.set(minutes);
    this.tell(null);
    // The save that is running sends this one next. Two at once could arrive in the wrong order.
    if (!saving) await this.save(minutes);
  }

  private async save(minutes: Minutes): Promise<void> {
    let changed = false;
    try {
      for (let next: Minutes | null = minutes; next !== null; ) {
        const sent: Minutes = next;
        await this.api.changeMember({ dailyMinutes: sent });
        this.plan.minutes.set(sent);
        changed = true;
        const wanted = this.wanted();
        next = wanted === sent ? null : wanted;
      }
    } catch (error) {
      const failure = this.session.checkAccess(error);
      if (failure && !this.gone) this.tell(failure);
    }
    this.wanted.set(null);
    // Today asks for the plan when it opens. If she is back there already, it may have asked too early.
    if (changed && this.gone) void this.plan.load();
  }

  private tell(failure: Failure | null): void {
    this.failure.set(failure);
    this.failed.emit(failure);
  }
}
