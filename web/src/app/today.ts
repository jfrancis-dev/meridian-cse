import { DatePipe, NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Step } from '../../../shared/plan';
import type { Today as TodayReply } from '../../../shared/quiz';
import { DayPlan } from './day-plan';
import type { Failure } from './failure';
import { PractiseTopic } from './practice/practise-topic';
import { StartPractice } from './practice/start-practice';
import { Session } from './session';
import { StartPlan } from './start-plan';
import { injectReward, TODAY_ENTRY } from './today-entries';

interface Shown {
  reply: TodayReply | null;
  step: Step | null;
}

const nothing: Shown = { reply: null, step: null };

@Component({
  imports: [DatePipe, NgComponentOutlet, PractiseTopic, RouterLink, StartPlan, StartPractice],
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
            <a class="tile" routerLink="/practice">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><path stroke-width="2.75" d="M4.5 6h.01M4.5 12h.01M4.5 18h.01"/></svg>
              <span>Choose a topic</span>
            </a>
            <a class="tile" routerLink="/mistakes">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h11a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 18 21H7zM4.5 7.5H7M4.5 12H7M4.5 16.5H7M11 8.5h4.5M11 12.5h3"/></svg>
              <span>Mistake Notebook</span>
            </a>
            @for (entry of entries; track entry) {
              <ng-container [ngComponentOutlet]="entry" />
            }
            <a class="tile" routerLink="/settings">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7.5h8M17 7.5h3M4 16.5h3M12 16.5h8"/><circle cx="14.5" cy="7.5" r="2.5"/><circle cx="9.5" cy="16.5" r="2.5"/></svg>
              <span>Settings</span>
            </a>
          </div>
          <!-- What else the reply brings. It stands last, so that no control moves when it comes. -->
          <div class="more">
            @let step = shown().step?.kind;
            @if (shown().reply; as today) {
              @if (step !== 'continue' && today.open; as open) {
                <a class="tile" [routerLink]="['/practice', open.id]">
                  Continue your practice ({{ open.answered }} of {{ open.total }} answered)
                </a>
              }
              @if (today.boss; as boss) {
                <a class="tile" [routerLink]="['/practice', boss.id]">
                  @if (boss.answered < boss.total) {
                    Continue the {{ boss.topic }} boss ({{ boss.answered }} of {{ boss.total }} answered)
                  } @else {
                    See how it went: {{ boss.topic }} boss
                  }
                </a>
              }
              @if (step !== 'diagnostic') {
                @if (today.diagnostic === null) {
                  <app-practise-topic
                    kind="diagnostic" label="Take the starting test (40 questions)"
                    line="It takes about an hour. You can stop at any time and continue later." (failed)="keepCode($event)"
                  />
                } @else if (today.diagnostic?.finished === false) {
                  <a class="tile" [routerLink]="['/practice', today.diagnostic.id]">
                    Continue the starting test ({{ today.diagnostic.answered }} of {{ today.diagnostic.total }} answered)
                  </a>
                }
              }
              @if (reward) {
                <ng-container [ngComponentOutlet]="reward.content" />
              }
            }
            @for (id of [main.code(), code()]; track $index) {
              @if (id) {
                <p class="soft code">If it keeps happening, send this code: {{ id }}</p>
              }
            }
          </div>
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
      padding: 0.625rem 1rem;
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
    /* On a computer it stands below the plan, beside the tiles. */
    @media (min-width: 48rem) {
      .halves {
        grid-template-rows: auto 1fr;
        row-gap: 1.25rem;
      }
      .tiles {
        grid-area: 1 / 2 / span 2;
      }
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
   * the reward doesn't know what it shows, so that this block comes in one piece.
   */
  protected readonly shown = linkedSignal<Shown, Shown>({
    source: () => (this.reward?.state.waiting() ? nothing : { reply: this.plan.reply(), step: this.plan.step() }),
    computation: (now, before) => (now.reply ? now : (before?.value ?? now)),
  });
  protected readonly me = computed(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });

  /** The code of a start in the block below that failed. It stands last, where it moves nothing. */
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
