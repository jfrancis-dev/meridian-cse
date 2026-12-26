import type { Routes } from '@angular/router';
import { Answers } from './answers';
import { Exam } from './exam';
import { StartMock } from './start';

/** The line of this module in `app.routes.ts`. */
export const mockScreens: Routes = [
  { path: 'mock', component: StartMock },
  { path: 'mock/:id', component: Exam },
  { path: 'mock/:id/answers', component: Answers },
];
