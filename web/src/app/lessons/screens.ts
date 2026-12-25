import type { Routes } from '@angular/router';
import { Lesson } from './lesson';
import { Lessons } from './lessons';

/** Loaded with the first visit to a lesson screen, because the lessons and the CDK are too big for the start. */
export const screens: Routes = [
  { path: '', component: Lessons },
  { path: ':slug', component: Lesson },
];
