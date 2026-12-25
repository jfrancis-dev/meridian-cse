import type { Routes } from '@angular/router';
import { Cards } from './cards';

/** The line of these screens in `app.routes.ts`. The production build drops the preview, like `dev/questions`. */
export const effectScreens: Routes = [
  { path: 'cards', component: Cards },
  ...(ngDevMode
    ? [{ path: 'dev/effects', loadComponent: () => import('./effects-preview').then((m) => m.EffectsPreview) }]
    : []),
];
