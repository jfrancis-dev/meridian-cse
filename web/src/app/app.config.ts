import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { lessonEntry } from './lessons/entry';
import { mockEntry } from './mock/entry';
import { pathEntry } from './path/entry';
import { progressEntry } from './progress/entry';
import { effects } from './rewards/effects/effects';
import { rewards } from './rewards/providers';
import { chest } from './today/providers';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    // A module adds one line here, with its list of providers: its entry on Today (`today-entries.ts`), and
    // `provideAppInitializer` to listen to moments. Today shows the entries in this order.
    ...lessonEntry,
    ...pathEntry,
    ...rewards,
    ...progressEntry,
    ...mockEntry,
    ...effects,
    ...chest,
  ],
};
