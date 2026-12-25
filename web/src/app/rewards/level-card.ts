import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import { levelAt } from '../../../../shared/rewards/levels';
import { DayPlan } from '../day-plan';
import { Rewards } from './rewards';

const inDays = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** Her level, XP and streak on Today. */
@Component({
  imports: [DecimalPipe],
  selector: 'app-level-card',
  template: `
    @if (me(); as me) {
      <section class="panel" aria-label="Your level">
        @let level = at();
        <div class="top">
          <p class="level">SG {{ level.level }}</p>
          <p>{{ me.xp | number }} XP</p>
        </div>
        <div class="bar" aria-hidden="true"><div [style.width.%]="filled()"></div></div>
        @if (level.next !== null) {
          <p class="soft">{{ level.next - me.xp | number }} XP to SG {{ level.level + 1 }}</p>
        }
        <p class="soft">Level shows effort, not your predicted exam score.</p>
        @for (line of streak(); track $index) {
          <p>{{ line }}</p>
        }
      </section>
    }
  `,
  styles: `
    :host {
      flex: 1 1 100%;
      order: 1; /* below the tiles */
    }
    :host:empty {
      display: none;
    }
    section {
      display: grid;
      gap: 0.25rem;
      padding: 1rem;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.25rem 1rem;
    }
    .level {
      color: var(--accent);
      font-size: 1.25rem;
      font-weight: 700;
      line-height: 1.25;
    }
    .bar {
      height: 0.625rem;
      border: 1px solid var(--control-line);
      border-radius: 1rem;
      background: var(--muted);
      overflow: hidden;
    }
    .bar div {
      height: 100%;
      background: var(--accent);
    }
  `,
})
export class LevelCard {
  private readonly rewards = inject(Rewards);
  protected readonly me = this.rewards.me;
  protected readonly at = computed(() => levelAt(this.me()?.xp ?? 0));
  /** How much of this level is done, in percent. */
  protected readonly filled = computed(() => {
    const { from, next } = this.at();
    return next === null ? 100 : (((this.me()?.xp ?? 0) - from) / (next - from)) * 100;
  });
  /** Empty if the server sends no streak. */
  protected readonly streak = computed(() => {
    const streak = this.me()?.streak;
    if (!streak) return [];
    const { days, longest, rested } = streak;
    if (days === 0) return [longest > 0 ? `Welcome back. Longest: ${inDays(longest)}` : 'A day counts after 5 answers.'];
    const lines = [`Streak: ${inDays(days)}`];
    if (longest > days) lines.push(`Longest: ${inDays(longest)}`);
    if (rested > 0)
      lines.push(`You rested ${inDays(rested)}, and your streak is safe. Two rest days a week are covered.`);
    return lines;
  });

  constructor() {
    const { saved } = inject(DayPlan);
    // At the start, and again when an answer that waited in the browser has paid.
    effect(() => {
      saved();
      untracked(() => void this.rewards.refresh());
    });
  }
}
