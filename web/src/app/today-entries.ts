import { inject, InjectionToken, type Signal, type Type } from '@angular/core';
import type { NextLesson } from '../../../shared/plan';

/** What a reward tells Today about itself. */
export interface RewardState {
  /** What its button does now, in a word, or null if it has none. Null without a plan. */
  readonly offers: Signal<string | null>;
  /** The longest text of its button, for the room that it has below another one. */
  readonly longestLabel: string;
  /** What she can still do for it today, as a sentence behind the line of the plan, or null. */
  readonly hint: Signal<string | null>;
  /** The longest form of every hint, so that the room is high enough. */
  readonly hints: readonly string[];
  /** It doesn't need the reviews that are due, so some can wait until tomorrow. False while that is not known. */
  readonly reviewsCanWait: Signal<boolean>;
  /** Why a tap or a load didn't work, with the code of the request. Today shows the text in the room below the main button. */
  readonly problem: Signal<{ text: string; code?: string | null } | null>;
  /** Every text that `problem` can have, so that the room is high enough for each. */
  readonly problems: readonly string[];
  /** She has tapped another button since, so a problem with a tap is over. */
  dismiss(): void;
  /** The plan has a new reply, and the reward doesn't know yet what it shows. Today then waits with the block below, so it
   * may not last long. What the content shows after it, also nothing, stays the same until her tap or the next Today. */
  readonly waiting: Signal<boolean>;
}

/** What she can earn on a day. Without one, Today only says "Done for today". */
export interface Reward {
  /** A service of the module, `providedIn: 'root'`. */
  state: Type<RewardState>;
  /**
   * Takes the place of the main button while the state offers something, also before the plan is done. It fills that room.
   * Only if the plan is done and reviews are due, they come first. It then stands below them, with its input `quiet`.
   */
  button: Type<unknown>;
  /** Stands first in the block that Today adds below everything else, on every day. Without content its host is empty. */
  content: Type<unknown>;
}

/** What a module adds to Today. Without the module, its part is simply not there. */
export interface TodayEntry {
  /**
   * Drawn between "Mistake Notebook" and "Settings", among the tiles. A link is an `a.tile`, and its host has
   * `display: contents`. Anything wider takes `flex: 1 1 100%; order: 1`, so it stands below all tiles. If it can
   * have nothing to show, it needs the style `:host:empty { display: none }`, or a gap stays.
   */
  component?: Type<unknown>;
  /** Drawn on the screen with the settings, above "Sign out". */
  setting?: Type<unknown>;
  /** The module's part of the daily plan, or null if nothing is left to do. Only the daily plan (`day-plan.ts`) reads it. */
  next?: () => Promise<NextLesson | null>;
  /**
   * Sends what the module still keeps in the browser, and gives true if some of it was saved, by this call or by one before it. The daily plan calls it
   * with every load, and loads again after a true. It never rejects, and `next` is called only when it is over.
   */
  sendUnsent?: () => Promise<boolean>;
  /** Today draws the first one that a module has. */
  reward?: Reward;
}

/**
 * A module exports `{ provide: TODAY_ENTRY, multi: true, useValue: … }` in its list of providers, or `useFactory` if
 * `next` needs a service. The order is that of `app.config.ts`.
 */
export const TODAY_ENTRY = new InjectionToken<readonly TodayEntry[]>('TODAY_ENTRY');

/** The reward and its state, or null if no module has one. */
export function injectReward(): (Omit<Reward, 'state'> & { state: RewardState }) | null {
  const reward = inject(TODAY_ENTRY, { optional: true })?.find((entry) => entry.reward)?.reward;
  return reward ? { ...reward, state: inject(reward.state) } : null;
}
