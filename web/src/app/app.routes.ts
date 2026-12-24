import { Routes } from '@angular/router';
import { Player } from './practice/player';
import { Topics } from './practice/topics';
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
  ...development,
  { path: '**', redirectTo: '' },
];
