import type { Routes } from '@angular/router';
import { Exam } from './exam';
import { StartMock } from './start';

/** The line of this module in `app.routes.ts`. */
export const mockScreens: Routes = [
  { path: 'mock', component: StartMock },
  { path: 'mock/:id', component: Exam },
];
