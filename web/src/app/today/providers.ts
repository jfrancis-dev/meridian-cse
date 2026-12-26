import type { Provider } from '@angular/core';
import { TODAY_ENTRY, type TodayEntry } from '../today-entries';
import { Chest } from './chest';
import { ChestButton } from './chest-button';
import { ChestContent } from './chest-content';
import { ChestStatus } from './chest-status';

/** The line of the chest in `app.config.ts`. */
export const chest: Provider[] = [
  {
    provide: TODAY_ENTRY,
    multi: true,
    useValue: { reward: { state: Chest, button: ChestButton, status: ChestStatus, content: ChestContent } } satisfies TodayEntry,
  },
];
