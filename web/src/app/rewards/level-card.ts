import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import type { Me } from '../../../../shared/api';
import { levelAt } from '../../../../shared/rewards/levels';
import { DayPlan } from '../day-plan';
import { Rewards } from './rewards';

const inDays = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

function linesOf({ days, longest, rested }: NonNullable<Me['streak']>): string[] {
  if (days === 0) return [longest > 0 ? `Welcome back. Longest: ${inDays(longest)}` : 'A day counts after 5 answers.'];
  const lines = [`Streak: ${inDays(days)}`];
  if (longest > days) lines.push(`Longest: ${inDays(longest)}`);
  if (rested > 0) lines.push(`You rested ${inDays(rested)}, and your streak is safe. Two rest days a week are covered.`);
  return lines;
}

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
          <p class="xp">{{ me.xp | number }} XP</p>
        </div>
        <div class="bar" aria-hidden="true"><div [style.width.%]="filled()"></div></div>
        <div class="room" data-longest="1,575 XP to SG 33">
          @if (level.next !== null) {
            <p class="soft">{{ level.next - me.xp | number }} XP to SG {{ level.level + 1 }}</p>
          }
        </div>
        <p class="soft">Level shows effort, not your predicted exam score.</p>
        @if (me.streak; as streak) {
          <div class="room" [attr.data-longest]="longest">
            <div>
              @for (line of linesOf(streak); track $index) {
                <p>{{ line }}</p>
              }
            </div>
          </div>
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
    /* The widths don't follow the texts. Or one more digit could put the XP on a line of its own, and move what is below. */
    .level {
      flex: 0 0 4rem;
      color: var(--accent);
      font-size: 1.25rem;
      font-weight: 700;
      line-height: 1.25;
    }
    .xp {
      flex: 0 0 5rem;
      text-align: end;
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
  protected readonly linesOf = linesOf;
  protected readonly longest = linesOf({ days: 100, longest: 101, rested: 2 }).join('\n');

  constructor() {
    const { saved } = inject(DayPlan);
    // At the start, and again when an answer that waited in the browser has paid.
    effect(() => {
      saved();
      untracked(() => void this.rewards.refresh());
    });
  }
}
