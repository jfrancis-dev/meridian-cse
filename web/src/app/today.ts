import { DatePipe, NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Step } from '../../../shared/plan';
import type { Today as TodayReply } from '../../../shared/quiz';
import { DailyMinutes } from './daily-minutes';
import { DayPlan } from './day-plan';
import type { Failure } from './failure';
import { PractiseTopic } from './practice/practise-topic';
import { StartPractice } from './practice/start-practice';
import { Session } from './session';
import { SignOutButton } from './sign-out-button';
import { StartPlan } from './start-plan';
import { ThemeSwitch } from './theme-switch';
import { injectReward, TODAY_ENTRY } from './today-entries';

interface Shown {
  reply: TodayReply | null;
  step: Step | null;
}

const nothing: Shown = { reply: null, step: null };

@Component({
  imports: [DailyMinutes, DatePipe, NgComponentOutlet, PractiseTopic, RouterLink, SignOutButton, StartPlan, StartPractice, ThemeSwitch],
  selector: 'app-today',
  // Or a tab that stayed open overnight would still show the plan of yesterday.
  host: { '(document:visibilitychange)': 'look()' },
  template: `
    @if (me(); as me) {
      <main class="screen columns">
        <h1>Today</h1>
        <div class="halves">
          <div>
            <section class="countdown panel" aria-label="Time until the exam">
              <strong>{{ me.daysLeft }}</strong>
              <p>
                {{ me.daysLeft === 1 ? 'day' : 'days' }} until the exam<br />
                <span class="soft">{{ me.examDate | date: 'EEEE, MMMM d, y' }}</span>
              </p>
            </section>
            <app-start-plan #main />
            <app-start-practice [quiet]="true" [silent]="true" (failed)="main.tell($event)" />
          </div>
          <div class="tiles">
            <a class="tile" routerLink="/practice">Choose a topic</a>
            <a class="tile" routerLink="/mistakes">Mistake Notebook</a>
            @for (entry of entries; track entry) {
              <ng-container [ngComponentOutlet]="entry" />
            }
          </div>
        </div>
        <app-daily-minutes (failed)="keepCode($event)" />
        <app-sign-out-button />
        <app-theme-switch />
        <!-- What else the reply brings. It stands last, so that no control moves when it comes. -->
        <div class="halves more">
          @let step = shown().step?.kind;
          @if (shown().reply; as today) {
            @if (reward) {
              <ng-container [ngComponentOutlet]="reward.content" />
            }
            @if (step !== 'continue' && today.open; as open) {
              <div>
                <a class="tile" [routerLink]="['/practice', open.id]">
                  Continue your practice ({{ open.answered }} of {{ open.total }} answered)
                </a>
              </div>
            }
            @if (today.boss; as boss) {
              <div>
                <a class="tile" [routerLink]="['/practice', boss.id]">
                  @if (boss.answered < boss.total) {
                    Continue the {{ boss.topic }} boss ({{ boss.answered }} of {{ boss.total }} answered)
                  } @else {
                    See how it went: {{ boss.topic }} boss
                  }
                </a>
              </div>
            }
            @if (step !== 'diagnostic') {
              @if (today.diagnostic === null) {
                <div>
                  <app-practise-topic
                    kind="diagnostic" label="Take the starting test (40 questions)"
                    line="It takes about an hour. You can stop at any time and continue later." (failed)="keepCode($event)"
                  />
                </div>
              } @else if (today.diagnostic?.finished === false) {
                <div>
                  <a class="tile" [routerLink]="['/practice', today.diagnostic.id]">
                    Continue the starting test ({{ today.diagnostic.answered }} of {{ today.diagnostic.total }} answered)
                  </a>
                </div>
              }
            }
          }
          @for (id of [main.code(), code()]; track $index) {
            @if (id) {
              <div><p class="soft code">If it keeps happening, send this code: {{ id }}</p></div>
            }
          }
        </div>
      </main>
    }
  `,
  styles: `
    .countdown {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 1rem;
      padding: 0.75rem 1rem;
    }
    strong {
      color: var(--accent);
      font-size: 2rem;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }
    /* An odd last tile fills its row, so a missing module leaves no hole. */
    .tiles {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    .more:not(:has(> :not(:empty))) {
      display: none;
    }
    .code {
      overflow-wrap: anywhere;
    }
  `,
})
export class Today {
  private readonly session = inject(Session);
  protected readonly plan = inject(DayPlan);
  /** What the modules add, if there are any. */
  protected readonly entries = (inject(TODAY_ENTRY, { optional: true }) ?? []).flatMap((entry) => entry.component ?? []);
  protected readonly reward = injectReward();
  /**
   * The newest reply. If a later load fails it stays, or the page would get shorter and move under her finger. And while
   * the reward doesn't know what it shows, because it stands above the rest.
   */
  protected readonly shown = linkedSignal<Shown, Shown>({
    source: () => (this.reward?.state.waiting() ? nothing : { reply: this.plan.reply(), step: this.plan.step() }),
    computation: (now, before) => (now.reply ? now : (before?.value ?? now)),
  });
  protected readonly me = computed(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });

  /** The code of a start in the block below, or of a choice of minutes, that failed. It stands last, where it moves nothing. */
  protected readonly code = signal<string | null>(null);

  constructor() {
    this.plan.open();
    inject(DestroyRef).onDestroy(() => this.plan.close());
  }

  protected keepCode(failure: Failure | null): void {
    this.code.set(failure?.requestId ?? null);
  }

  protected look(): void {
    if (document.visibilityState === 'visible') void this.plan.load();
  }
}
