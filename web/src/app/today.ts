import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Session } from './session';
import { SignOutButton } from './sign-out-button';

@Component({
  imports: [DatePipe, SignOutButton],
  selector: 'app-today',
  template: `
    @if (me(); as me) {
      <main class="screen">
        <h1>Today</h1>
        <section class="countdown" aria-label="Time until the exam">
          <strong>{{ me.daysLeft }}</strong>
          <p>
            {{ me.daysLeft === 1 ? 'day' : 'days' }} until the exam<br />
            <span class="soft">{{ me.examDate | date: 'EEEE, MMMM d, y' }}</span>
          </p>
        </section>
        <p>You are signed in. Practice will appear here soon.</p>
        <app-sign-out-button />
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
      border-radius: 1rem;
      background: var(--card);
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
  private readonly session = inject(Session);
  protected readonly me = computed(() => {
    const state = this.session.state();
    return state.status === 'ready' ? state.me : null;
  });
}
