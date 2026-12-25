import { InjectionToken, type Type } from '@angular/core';

/** What a module adds to Today. Without the module, its part is simply not there. */
export interface TodayEntry {
  /**
   * Drawn between "Mistake Notebook" and "Sign out". If it can have nothing to show, it needs the style
   * `:host:empty { display: none }`, or the grid leaves a gap.
   */
  component?: Type<unknown>;
  /** The module's part of the daily plan, or null if nothing is left to do. Only the daily plan (task 9b) reads it. */
  next?: () => Promise<{ label: string; link: string } | null>;
}

/**
 * A module exports `{ provide: TODAY_ENTRY, multi: true, useValue: … }` in its list of providers, or `useFactory` if
 * `next` needs a service. The order is that of `app.config.ts`.
 */
export const TODAY_ENTRY = new InjectionToken<readonly TodayEntry[]>('TODAY_ENTRY');
