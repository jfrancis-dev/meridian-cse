import { DatePipe, NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Today as TodayReply } from '../../../shared/quiz';
import { Api } from './api';
import { StartPractice } from './practice/start-practice';
import { sendUnsent } from './practice/unsent';
import { Session } from './session';
import { SignOutButton } from './sign-out-button';
import { ThemeSwitch } from './theme-switch';
import { TODAY_ENTRY } from './today-entries';

@Component({
  imports: [DatePipe, NgComponentOutlet, RouterLink, SignOutButton, StartPractice, ThemeSwitch],
  selector: 'app-today',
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
            @let due = today()?.due ?? 0;
            <app-start-practice [quiet]="due > 0" />
            <!-- After the button, so that it never moves when these arrive. -->
            @if (due > 0) {
              <app-start-practice kind="review" [label]="'Start reviews (' + due + ' due)'" />
            }
            @if (today()?.open; as open) {
              <a class="tile" [routerLink]="['/practice', open.id]">
                Continue your practice ({{ open.answered }} of {{ open.total }} answered)
              </a>
            }
            @if (diagnostic() === null) {
              <app-start-practice kind="diagnostic" [quiet]="true" label="Take the starting test (40 questions)" />
              <p class="soft">It takes about an hour. You can stop at any time and continue later.</p>
            }
            @if (diagnostic(); as test) {
              @if (!test.finished) {
                <a class="tile" [routerLink]="['/practice', test.id]">
                  Continue the starting test ({{ test.answered }} of {{ test.total }} answered)
                </a>
              }
            }
          </div>
          <div class="tiles">
            <a class="tile" routerLink="/practice">Choose a topic</a>
            <a class="tile" routerLink="/mistakes">Mistake Notebook</a>
            @for (entry of entries; track entry) {
              <ng-container [ngComponentOutlet]="entry" />
            }
          </div>
        </div>
        <app-sign-out-button />
        <app-theme-switch />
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
  `,
})
export class Today {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  private readonly destroyRef = inject(DestroyRef);
  /** What the modules add, if there are any. */
  protected readonly entries = (inject(TODAY_ENTRY, { optional: true }) ?? []).flatMap((entry) => entry.component ?? []);
  protected readonly today = signal<TodayReply | null>(null);
  /** Null only if the server says that she never started it. Undefined without a reply. */
  protected readonly diagnostic = computed(() => this.today()?.diagnostic);
  protected readonly me = computed(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });

  constructor() {
    void this.load();
  }

  /** Answers that could not be saved go out again meanwhile. If one is saved, there is less to do. */
  private async load(): Promise<void> {
    const sending = sendUnsent(this.api);
    await this.count();
    if ((await sending) && !this.destroyRef.destroyed) await this.count();
  }

  /** Without a reply what depends on it is missing, and everything else still works. */
  private async count(): Promise<void> {
    try {
      this.today.set(await this.api.today());
    } catch (error) {
      if (!this.destroyRef.destroyed) this.session.checkAccess(error);
    }
  }
}
