import { DecimalPipe } from '@angular/common';
import { Component, computed, effect, inject, untracked } from '@angular/core';
import type { Me } from '../../../../shared/api';
import { levelAt } from '../../../../shared/rewards/levels';
import { DayPlan } from '../day-plan';
import { Rewards } from './rewards';

type Streak = NonNullable<Me['streak']>;
const inDays = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

function linesOf({ days, longest }: Streak): string[] {
  if (days === 0) return [longest > 0 ? `Welcome back. Longest: ${inDays(longest)}` : 'A day counts after 5 answers.'];
  return [`Streak: ${inDays(days)}`, ...(longest > days ? [`Longest: ${inDays(longest)}`] : [])];
}
const restOf = ({ rested }: Streak) =>
  rested > 0 ? `You rested ${inDays(rested)}. Your streak is safe.` : 'Two rest days a week are covered.';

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
          <!-- The first two only keep the room for the longest streak. -->
          <div class="room streak">
            <div class="top" aria-hidden="true">
              @for (line of linesOf(most); track $index) {
                <span class="room" [attr.data-longest]="line"></span>
              }
            </div>
            <span class="room" aria-hidden="true" [attr.data-longest]="linesOf({ days: 0, longest: 100, rested: 0 })"></span>
            <div class="top">
              @for (line of linesOf(streak); track $index) {
                <p>{{ line }}</p>
              }
            </div>
          </div>
          <div class="room" [attr.data-longest]="restOf(most)">
            <p class="soft">{{ restOf(streak) }}</p>
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      flex: 1 1 100%;
      order: 1; /* below the tiles */
      margin-top: 0.5rem;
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
    .streak {
      margin-top: 0.5rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--line);
    }
    .streak .top > :first-child {
      font-weight: 650;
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
  protected readonly restOf = restOf;
  protected readonly most: Streak = { days: 888, longest: 889, rested: 2 };

  constructor() {
    const { saved } = inject(DayPlan);
    // At the start, and again when an answer that waited in the browser has paid.
    effect(() => {
      saved();
      untracked(() => void this.rewards.refresh());
    });
  }
}
