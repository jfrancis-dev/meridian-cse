import { InjectionToken, type Type } from '@angular/core';
import type { NextLesson } from '../../../shared/plan';

/** What a module adds to Today. Without the module, its part is simply not there. */
export interface TodayEntry {
  /**
   * Drawn between "Mistake Notebook" and "Sign out", among the tiles. A link is an `a.tile`, and its host has
   * `display: contents`. Anything wider takes `flex: 1 1 100%; order: 1`, so it stands below all tiles. If it can
   * have nothing to show, it needs the style `:host:empty { display: none }`, or a gap stays.
   */
  component?: Type<unknown>;
  /** The module's part of the daily plan, or null if nothing is left to do. Only the daily plan (`day-plan.ts`) reads it. */
  next?: () => Promise<NextLesson | null>;
  /**
   * Sends what the module still keeps in the browser, and gives true if some of it was saved. The daily plan calls it
   * with every load, and loads again after a true. It never rejects, and `next` is called only when it is over.
   */
  sendUnsent?: () => Promise<boolean>;
}

/**
 * A module exports `{ provide: TODAY_ENTRY, multi: true, useValue: … }` in its list of providers, or `useFactory` if
 * `next` needs a service. The order is that of `app.config.ts`.
 */
export const TODAY_ENTRY = new InjectionToken<readonly TodayEntry[]>('TODAY_ENTRY');
