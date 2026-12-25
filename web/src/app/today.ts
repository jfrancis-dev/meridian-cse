import { DatePipe, NgComponentOutlet } from '@angular/common';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Today as TodayReply } from '../../../shared/quiz';
import { Api } from './api';
import { StartPractice } from './practice/start-practice';
import { Session } from './session';
import { SignOutButton } from './sign-out-button';
import { ThemeSwitch } from './theme-switch';
import { TODAY_ENTRY } from './today-entries';

@Component({
  imports: [DatePipe, NgComponentOutlet, RouterLink, SignOutButton, StartPractice, ThemeSwitch],
  selector: 'app-today',
  template: `
    @if (me(); as me) {
      <main class="screen">
        <h1>Today</h1>
        <section class="countdown panel" aria-label="Time until the exam">
          <strong>{{ me.daysLeft }}</strong>
          <p>
            {{ me.daysLeft === 1 ? 'day' : 'days' }} until the exam<br />
            <span class="soft">{{ me.examDate | date: 'EEEE, MMMM d, y' }}</span>
          </p>
        </section>
        <app-start-practice />
        <!-- After the button, so that it never moves when these arrive. -->
        @let due = today()?.due ?? 0;
        @if (due > 0) {
          <app-start-practice kind="review" [label]="'Start reviews (' + due + ' due)'" />
        }
        @if (today()?.open; as open) {
          <a [routerLink]="['/practice', open.id]">
            Continue your practice ({{ open.answered }} of {{ open.total }} answered)
          </a>
        }
        <a routerLink="/practice">Choose a topic</a>
        <a routerLink="/mistakes">Mistake Notebook</a>
        @for (entry of entries; track entry) {
          <ng-container [ngComponentOutlet]="entry" />
        }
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
      padding: 1.25rem;
    }
    strong {
      color: var(--accent);
      font-size: 3.5rem;
      font-variant-numeric: tabular-nums;
      line-height: 1;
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
  protected readonly me = computed(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });

  constructor() {
    void this.load();
  }

  /** Without a reply those two are missing, and everything else still works. */
  private async load(): Promise<void> {
    try {
      this.today.set(await this.api.today());
    } catch (error) {
      if (!this.destroyRef.destroyed) this.session.checkAccess(error);
    }
  }
}
