import { Routes } from '@angular/router';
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
  ...development,
  { path: '**', redirectTo: '' },
];
