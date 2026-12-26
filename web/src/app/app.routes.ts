import { Routes } from '@angular/router';
import { lessonScreens } from './lessons/routes';
import { Mistake } from './mistakes/mistake';
import { Notebook } from './mistakes/notebook';
import { mockScreens } from './mock/screens';
import { pathScreens } from './path/screens';
import { Player } from './practice/player';
import { Topics } from './practice/topics';
import { progressScreens } from './progress/screens';
import { effectScreens } from './rewards/effects/screens';
import { Settings } from './settings';
import { Today } from './today';

// The production build replaces ngDevMode with false, which drops the preview page.
const development: Routes = ngDevMode
  ? [
      {
        path: 'dev/questions',
        loadComponent: () => import('./question/question-preview').then((m) => m.QuestionPreview),
      },
    ]
  : [];

export const routes: Routes = [
  { path: '', component: Today },
  { path: 'practice', component: Topics },
  { path: 'practice/:id', component: Player },
  { path: 'mistakes', component: Notebook },
  { path: 'mistakes/:questionId', component: Mistake },
  { path: 'settings', component: Settings },
  ...development,
  // A module adds one line here, with the route list from its folder.
  ...effectScreens,
  ...lessonScreens,
  ...mockScreens,
  ...pathScreens,
  ...progressScreens,
  { path: '**', redirectTo: '' },
];
