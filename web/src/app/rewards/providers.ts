import { inject, provideAppInitializer, type EnvironmentProviders, type Provider } from '@angular/core';
import { TODAY_ENTRY } from '../today-entries';
import { LevelCard } from './level-card';
import { Rewards } from './rewards';

/** The line of this module in `app.config.ts`. */
export const rewards: (Provider | EnvironmentProviders)[] = [
  { provide: TODAY_ENTRY, multi: true, useValue: { component: LevelCard } },
  provideAppInitializer(() => void inject(Rewards)), // it listens from the start
];
